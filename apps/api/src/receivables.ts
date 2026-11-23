import { createHash } from "node:crypto";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
  defaultReceivableStatus, receivableDueWindows, receivableStatuses,
  type PartnerReceivableSummary, type PartnerStatus, type ReceivableDetail,
  type ReceivableRegister, type ReceivableRow, type ReceivableStatus,
} from "@wdms/shared";
import { Prisma, type Receivable, type ReceivableActivityKind } from "../generated/prisma/client.ts";
import type { Database } from "./db.ts";
import { officeDate } from "./deployment-dates.ts";
import { dateOnly } from "./deployments.ts";
import type { Clock } from "./expiration.ts";

const date = dateOnly.refine(value => value >= "0001-01-01", "Enter a year from 0001 to 9999.");
const asDate = (value: string) => new Date(value + "T00:00:00Z");
const day = (value: Date) => value.toISOString().slice(0, 10);
const money = z.string().trim().regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter a positive amount with up to two decimal places.")
  .refine(value => /[1-9]/.test(value), "Enter an amount greater than zero.")
  .transform(value => new Prisma.Decimal(value).toFixed(2));
const reference = z.string().trim().max(160).nullable().optional().transform(value => value || null);
const optionalDate = date.nullish().transform(value => value ?? null);
const reason = z.string().trim().min(1, "Enter a reason.").max(1000);
export const receivableId = z.string().uuid().transform(value => value.toLowerCase());
export const receivableRequestKey = z.string().regex(/^[\w.-]{1,128}$/, "Supply a valid Idempotency-Key header.");

const terms = z.object({
  description: z.string().trim().min(1).max(400),
  amount: money,
  billingDate: date,
  dueDate: date,
  serviceFrom: optionalDate,
  serviceTo: optionalDate,
  reference,
}).strict();

function validateTerms(input: z.output<typeof terms>, ctx: z.RefinementCtx) {
  if (input.dueDate < input.billingDate) {
    ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Due date must be on or after the billing date." });
  }
  if (input.serviceFrom && !input.serviceTo) {
    ctx.addIssue({ code: "custom", path: ["serviceTo"], message: "Enter the last date of the service period." });
  } else if (!input.serviceFrom && input.serviceTo) {
    ctx.addIssue({ code: "custom", path: ["serviceFrom"], message: "Enter the first date of the service period." });
  } else if (input.serviceFrom && input.serviceTo && input.serviceFrom > input.serviceTo) {
    ctx.addIssue({ code: "custom", path: ["serviceTo"], message: "Service end must be on or after the service start." });
  }
}

const draftTerms = terms.superRefine(validateTerms);
export const createReceivableInput = terms.extend({ partnerId: receivableId }).superRefine(validateTerms);
export const draftVersion = z.object({ version: z.number().int().min(1).max(2_147_483_647) }).strict();
export const editReceivableInput = terms.partial().merge(draftVersion)
  .refine(input => Object.keys(input).length > 1, "Supply at least one change.");
export const paymentInput = z.object({ amount: money, receivedOn: date, reference }).strict();
export const correctionInput = z.object({ reason }).strict();
export const adjustmentInput = correctionInput.extend({ direction: z.enum(["charge", "credit"]), amount: money });

export const receivableFilters = z.object({
  partnerId: receivableId.optional(),
  status: z.enum(receivableStatuses).default(defaultReceivableStatus),
  dueFrom: date.optional(),
  dueTo: date.optional(),
  dueWindow: z.enum(receivableDueWindows).optional(),
  page: z.string().regex(/^[1-9]\d{0,7}$/, "Use a positive page number.").transform(Number).optional(),
}).strict().superRefine((filters, ctx) => {
  if (filters.dueFrom && filters.dueTo && filters.dueFrom > filters.dueTo) {
    ctx.addIssue({ code: "custom", path: ["dueTo"], message: "Due to must be on or after Due from." });
  }
  if (filters.dueWindow && (filters.dueFrom || filters.dueTo)) {
    ctx.addIssue({ code: "custom", path: ["dueWindow"], message: "Choose a due-date preset or a custom date range." });
  }
});

type Transaction = Prisma.TransactionClient;
type Filters = z.output<typeof receivableFilters>;
type BalanceRow = Receivable & { partnerName: string; partnerStatus: PartnerStatus; netBilled: Prisma.Decimal; netPaid: Prisma.Decimal; outstanding: Prisma.Decimal };

// Aggregate the two sources independently so multiple payments and adjustments never multiply each other.
function balances(where: Prisma.Sql) {
  return Prisma.sql`
    SELECT billed.*, billed."netBilled" - billed."netPaid" AS outstanding
    FROM (
      SELECT r.*, p.name AS "partnerName", p.status AS "partnerStatus",
        CASE WHEN r.state = 'Posted' THEN r.amount + COALESCE(a.amount, 0) ELSE 0 END AS "netBilled",
        COALESCE(pay.amount, 0) AS "netPaid"
      FROM "Receivable" r
      JOIN "Partner" p ON p.id = r."partnerId"
      LEFT JOIN LATERAL (
        SELECT SUM(CASE e.kind WHEN 'Charge' THEN e.amount ELSE -e.amount END) AS amount
        FROM "ReceivableActivity" e
        WHERE r.state = 'Posted' AND e."receivableId" = r.id AND e.kind IN ('Charge', 'Credit')
      ) a ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(payment.amount) AS amount
        FROM "ReceivablePayment" payment
        WHERE r.state = 'Posted' AND payment."receivableId" = r.id
          AND NOT EXISTS (
            SELECT 1 FROM "ReceivableActivity" e WHERE e."paymentId" = payment.id AND e.kind = 'PaymentReversed'
          )
      ) pay ON TRUE
      WHERE ${where}
    ) billed`;
}

const statusPredicate: Record<ReceivableStatus, Prisma.Sql> = {
  all: Prisma.sql`TRUE`,
  open: Prisma.sql`state = 'Posted' AND outstanding > 0`,
  unpaid: Prisma.sql`state = 'Posted' AND outstanding > 0 AND "netPaid" = 0`,
  partially_paid: Prisma.sql`state = 'Posted' AND outstanding > 0 AND "netPaid" > 0`,
  settled: Prisma.sql`state = 'Posted' AND outstanding = 0`,
  draft: Prisma.sql`state = 'Draft'`,
  discarded: Prisma.sql`state = 'Discarded'`,
  voided: Prisma.sql`state = 'Voided'`,
};

function termsOf(row: Receivable) {
  return {
    description: row.description, amount: row.amount.toFixed(2), reference: row.reference,
    billingDate: day(row.billingDate), dueDate: day(row.dueDate),
    serviceFrom: row.serviceFrom && day(row.serviceFrom), serviceTo: row.serviceTo && day(row.serviceTo),
  };
}

function serialize(row: BalanceRow, today: string): ReceivableRow {
  const open = row.outstanding.gt(0);
  const settlement = row.state !== "Posted" ? null
    : !open ? "Settled" : row.netPaid.gt(0) ? "Partially paid" : "Unpaid";
  return {
    ...termsOf(row), id: row.id, partnerId: row.partnerId, partnerName: row.partnerName,
    partnerStatus: row.partnerStatus, state: row.state, settlement,
    netBilled: row.netBilled.toFixed(2), netPaid: row.netPaid.toFixed(2), outstanding: row.outstanding.toFixed(2),
    overdue: open && day(row.dueDate) < today,
  };
}

export async function listReceivables(db: Database, filters: Filters, clock: Clock): Promise<ReceivableRegister> {
  const today = day(officeDate(clock()));
  const where = [Prisma.sql`TRUE`];
  if (filters.partnerId) where.push(Prisma.sql`r."partnerId" = ${filters.partnerId}::uuid`);
  if (filters.dueFrom) where.push(Prisma.sql`r."dueDate" >= ${filters.dueFrom}::date`);
  if (filters.dueTo) where.push(Prisma.sql`r."dueDate" <= ${filters.dueTo}::date`);
  if (filters.dueWindow === "before_today") where.push(Prisma.sql`r."dueDate" < ${today}::date`);
  if (filters.dueWindow === "today_or_later") where.push(Prisma.sql`r."dueDate" >= ${today}::date`);
  const page = filters.page ?? 1;
  const pageSize = 25;
  const rows = await db.$queryRaw<(BalanceRow & { total: number } | { id: null; total: number })[]>`
    WITH filtered AS (
      SELECT * FROM (${balances(Prisma.join(where, " AND "))}) b WHERE ${statusPredicate[filters.status]}
    )
    SELECT entries.*, totals.total
    FROM (SELECT COUNT(*)::int AS total FROM filtered) totals
    LEFT JOIN LATERAL (
      SELECT * FROM filtered ORDER BY "dueDate", id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    ) entries ON TRUE
    ORDER BY entries."dueDate", entries.id`;
  return { page, pageSize, total: rows[0].total, rows: rows.flatMap(row => row.id === null ? [] : [serialize(row, today)]) };
}

export async function partnerReceivableSummary(db: Database, id: string, clock: Clock): Promise<PartnerReceivableSummary> {
  const today = day(officeDate(clock()));
  const [summary] = await db.$queryRaw<{ outstanding: Prisma.Decimal; overdue: Prisma.Decimal; found: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM "Partner" WHERE id = ${id}::uuid) AS found,
      COALESCE(SUM(outstanding), 0) AS outstanding,
      COALESCE(SUM(outstanding) FILTER (WHERE "dueDate" < ${today}::date), 0) AS overdue
    FROM (${balances(Prisma.sql`r."partnerId" = ${id}::uuid AND r.state = 'Posted'`)}) b`;
  if (!summary.found) throw new HTTPException(404, { message: "Partner not found." });
  return { outstanding: summary.outstanding.toFixed(2), overdue: summary.overdue.toFixed(2), officeDate: today };
}

async function findBalance(tx: Transaction, id: string) {
  const [row] = await tx.$queryRaw<BalanceRow[]>`${balances(Prisma.sql`r.id = ${id}::uuid`)}`;
  if (!row) throw new HTTPException(404, { message: "Receivable not found." });
  return row;
}

export async function readReceivable(db: Database, id: string, clock: Clock): Promise<ReceivableDetail> {
  const today = day(officeDate(clock()));
  return db.$transaction(async tx => {
    const row = await findBalance(tx, id);
    const events = await tx.receivableActivity.findMany({
      where: { receivableId: id }, orderBy: [{ at: "asc" }, { sequence: "asc" }], include: { actor: { select: { username: true } } },
    });
    const payments = await tx.receivablePayment.findMany({ where: { receivableId: id }, orderBy: [{ receivedOn: "asc" }, { id: "asc" }] });
    const reversed = new Set(events.filter(event => event.kind === "PaymentReversed").map(event => event.paymentId));
    return {
      ...serialize(row, today), version: row.version, postedAt: row.postedAt?.toISOString() ?? null,
      payments: payments.map(payment => ({
        id: payment.id, amount: payment.amount.toFixed(2), receivedOn: day(payment.receivedOn),
        reference: payment.reference, reversed: reversed.has(payment.id),
      })),
      activity: events.map(event => ({
        id: event.id, kind: event.kind, actor: event.actor.username, at: event.at.toISOString(),
        paymentId: event.paymentId, amount: event.amount?.toFixed(2) ?? null, reason: event.reason,
      })),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

function storedTerms(input: z.output<typeof terms>) {
  return {
    description: input.description, amount: input.amount, reference: input.reference,
    billingDate: asDate(input.billingDate), dueDate: asDate(input.dueDate),
    serviceFrom: input.serviceFrom ? asDate(input.serviceFrom) : null,
    serviceTo: input.serviceTo ? asDate(input.serviceTo) : null,
  };
}

function conflict(message: string): never {
  throw new HTTPException(409, { message });
}

async function lockReceivable(tx: Transaction, id: string) {
  const [row] = await tx.$queryRaw<Receivable[]>`SELECT * FROM "Receivable" WHERE id = ${id}::uuid FOR UPDATE`;
  if (!row) throw new HTTPException(404, { message: "Receivable not found." });
  return row;
}

function requireDraft(row: Receivable, version: number) {
  if (row.state !== "Draft") conflict("This receivable is no longer a draft.");
  if (version !== row.version) conflict("This draft has changed. Reload it before continuing.");
}

export function editReceivable(db: Database, id: string, actorId: string, input: z.output<typeof editReceivableInput>, clock: Clock) {
  return db.$transaction(async tx => {
    const row = await lockReceivable(tx, id);
    const { version, ...changes } = input;
    requireDraft(row, version);
    const updated = draftTerms.parse({ ...termsOf(row), ...changes });
    await tx.receivable.update({ where: { id }, data: { ...storedTerms(updated), version: { increment: 1 } } });
    await tx.receivableActivity.create({ data: { receivableId: id, actorId, kind: "Edited", at: clock() } });
    return { id };
  });
}

type Operation =
  | { kind: "create"; input: z.output<typeof createReceivableInput> }
  | { kind: "post" | "discard"; id: string; input: z.output<typeof draftVersion> }
  | { kind: "payment"; id: string; input: z.output<typeof paymentInput> }
  | { kind: "reverse"; id: string; paymentId: string; input: z.output<typeof correctionInput> }
  | { kind: "adjust"; id: string; input: z.output<typeof adjustmentInput> }
  | { kind: "void"; id: string; input: z.output<typeof correctionInput> };

async function applyOperation(tx: Transaction, actorId: string, operation: Operation, clock: Clock) {
  if (operation.kind === "create") {
    const { partnerId } = operation.input;
    if (!await tx.partner.findUnique({ where: { id: partnerId }, select: { id: true } })) {
      throw new HTTPException(404, { message: "Partner not found." });
    }
    const { id } = await tx.receivable.create({ data: { ...storedTerms(operation.input), partnerId }, select: { id: true } });
    await tx.receivableActivity.create({ data: { receivableId: id, actorId, kind: "Created", at: clock() } });
    return id;
  }

  const { id } = operation;
  const row = await lockReceivable(tx, id);
  const at = clock();
  const record = (kind: ReceivableActivityKind, extra?: { paymentId?: string; amount?: string | Prisma.Decimal; reason?: string }) =>
    tx.receivableActivity.create({ data: { receivableId: id, actorId, kind, at, ...extra } });

  if (operation.kind === "post" || operation.kind === "discard") {
    requireDraft(row, operation.input.version);
    const state = operation.kind === "post" ? "Posted" : "Discarded";
    await tx.receivable.update({ where: { id }, data: { state, postedAt: state === "Posted" ? at : null } });
    await record(state);
    return id;
  }

  if (operation.kind === "reverse") {
    const payment = await tx.receivablePayment.findUnique({
      where: { receivableId_id: { receivableId: id, id: operation.paymentId } },
      include: { activity: { where: { kind: "PaymentReversed" }, select: { id: true } } },
    });
    if (!payment) throw new HTTPException(404, { message: "Payment not found for this receivable." });
    if (payment.activity.length) conflict("This payment has already been reversed.");
    if (row.state !== "Posted") conflict("Only posted receivables can be corrected.");
    await record("PaymentReversed", { paymentId: payment.id, amount: payment.amount, reason: operation.input.reason });
    return id;
  }

  if (row.state !== "Posted") conflict("This receivable must be posted and open for changes.");
  const balance = await findBalance(tx, id);
  switch (operation.kind) {
    case "payment": {
      const { amount, receivedOn, reference } = operation.input;
      if (receivedOn > day(officeDate(at))) throw new HTTPException(400, { message: "Payment date must be today or earlier." });
      if (balance.outstanding.lt(amount)) conflict("Payment exceeds the current outstanding balance.");
      const payment = await tx.receivablePayment.create({ data: { receivableId: id, amount, receivedOn: asDate(receivedOn), reference } });
      await record("PaymentRecorded", { paymentId: payment.id, amount });
      break;
    }
    case "adjust": {
      const { amount, direction, reason } = operation.input;
      if (direction === "credit" && balance.outstanding.lt(amount)) conflict("Credit exceeds the current outstanding balance.");
      await record(direction === "charge" ? "Charge" : "Credit", { amount, reason });
      break;
    }
    case "void":
      if (balance.netPaid.gt(0)) conflict("Reverse active payments before voiding this receivable.");
      await tx.receivable.update({ where: { id }, data: { state: "Voided" } });
      await record("Voided", { reason: operation.input.reason });
      break;
  }
  return id;
}

export function writeReceivable(db: Database, actorId: string, key: string, operation: Operation, clock: Clock) {
  const endpoint = [operation.kind, "id" in operation ? operation.id : null, "paymentId" in operation ? operation.paymentId : null]
    .filter(Boolean).join("/");
  const fingerprint = createHash("sha256").update(JSON.stringify(operation.input)).digest("hex");
  const scope = { actorId, endpoint, key };
  const where = { actorId_endpoint_key: scope };
  return db.$transaction(async tx => {
    // The unique insert waits for another submission using the same key to commit or roll back.
    const claimed = await tx.receivableRequest.createMany({ data: { ...scope, fingerprint }, skipDuplicates: true });
    if (claimed.count === 0) {
      const prior = await tx.receivableRequest.findUniqueOrThrow({ where });
      if (prior.fingerprint !== fingerprint) conflict("This submission key is already in use for different details.");
      if (!prior.resultId) throw new Error("Receivable request has no committed result.");
      return { id: prior.resultId };
    }
    const id = await applyOperation(tx, actorId, operation, clock);
    await tx.receivableRequest.update({ where, data: { resultId: id } });
    return { id };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
