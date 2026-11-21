import { z } from "zod";
import {
  maxReminderLeadDays,
  reminderKinds,
  type ReminderKind,
  type ReminderList,
  type ReminderSettings,
  type ReminderSnapshot,
} from "@wdms/shared";
import type { Prisma } from "../generated/prisma/client.ts";
import type { Database } from "./db.ts";
import { assignmentStatus, millisecondsPerDay, officeDate } from "./deployment-dates.ts";

type Transaction = Prisma.TransactionClient;
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
const singleton = { id: 1 };
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export const reminderQuery = z.object({
  kind: z.enum(reminderKinds),
  q: z.string().trim().max(200).default(""),
  partnerId: z.string().uuid().optional(),
  includeSummary: z.literal("1").optional(),
}).strict();
export const reminderSettings = z.object({
  leadDays: z.number().int().min(0).max(maxReminderLeadDays),
}).strict();

export function classifyReminder(
  row: Parameters<typeof assignmentStatus>[0],
  today: Date,
  leadDays: number,
): { kind: ReminderKind; daysRemaining: number } | null {
  const status = assignmentStatus(row, today);
  const daysRemaining = (row.end.getTime() - today.getTime()) / millisecondsPerDay;
  if (status === "Expired") return { kind: "expired", daysRemaining };
  if (status === "Active" && daysRemaining <= leadDays) return { kind: "expiring", daysRemaining };
  return null;
}

function readRunState(tx: Transaction) {
  return tx.reminderRunState.findUnique({ where: singleton });
}

type RunContext = {
  checkedAt: Date;
  today: Date;
  officeToday: Date;
  checkedToday: boolean;
};

export function withReminderWrite<T>(
  db: Database,
  clock: Clock,
  action: (tx: Transaction, run: RunContext) => Promise<T>,
) {
  return db.$transaction(async tx => {
    // Acquire the same transaction lock before any deployment or settings row locks.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(150177644, 4)`;
    const last = await readRunState(tx);
    const now = clock();
    const officeToday = officeDate(now);
    // A delayed process or a clock adjustment cannot move the published snapshot backward.
    const checkedAt = last && last.checkedAt > now ? last.checkedAt : now;
    const today = checkedAt === now ? officeToday : officeDate(checkedAt);
    return action(tx, { checkedAt, today, officeToday, checkedToday: last?.officeDate.getTime() === today.getTime() });
  }, { timeout: 30_000 });
}

export function getReminderSettings(tx: Transaction): Promise<ReminderSettings> {
  return tx.reminderSetting.findUniqueOrThrow({ where: singleton, select: { leadDays: true } });
}

async function publishSnapshot(tx: Transaction, { checkedAt, today }: RunContext) {
  const { leadDays } = await getReminderSettings(tx);
  const deployments = await tx.deployment.findMany({
    select: { id: true, start: true, end: true, completedOn: true },
    where: { start: { lte: today }, OR: [{ completedOn: null }, { completedOn: { gte: today } }] },
  });
  const results = deployments.flatMap(row => {
    const reminder = classifyReminder(row, today, leadDays);
    return reminder ? [{ deploymentId: row.id, end: row.end, ...reminder }] : [];
  });
  await tx.reminderResult.deleteMany();
  if (results.length) await tx.reminderResult.createMany({ data: results });
  const state = { officeDate: today, checkedAt };
  await tx.reminderRunState.upsert({ where: singleton, update: state, create: state });
}

export function reconcileReminders(db: Database, clock: Clock = systemClock) {
  return withReminderWrite(db, clock, async (tx, run) => {
    if (!run.checkedToday) await publishSnapshot(tx, run);
  });
}

export function startReminderScheduler(db: Database, clock: Clock = systemClock) {
  const manilaUtcOffset = 8 * 60 * 60 * 1000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  async function check() {
    const nextMidnight = officeDate(clock()).getTime() + millisecondsPerDay - manilaUtcOffset;
    let delay: number;
    try {
      await reconcileReminders(db, clock);
      delay = Math.max(0, nextMidnight - clock().getTime());
    } catch (error) {
      console.error("Contract expiration check failed. Retrying in one minute.", error);
      delay = 60_000;
    }
    if (!stopped) {
      timer = setTimeout(() => { running = check(); }, delay);
    }
  }

  let running = check();
  return {
    initialCheck: running,
    stop() {
      stopped = true;
      clearTimeout(timer);
      return running;
    },
  };
}

export async function refreshDeploymentReminder(
  tx: Transaction,
  run: RunContext,
  row: Parameters<typeof classifyReminder>[0] & { id: string },
) {
  if (!run.checkedToday) {
    await publishSnapshot(tx, run);
    return;
  }

  const { leadDays } = await getReminderSettings(tx);
  const reminder = classifyReminder(row, run.today, leadDays);
  const where = { deploymentId: row.id };
  if (reminder) {
    const result = { end: row.end, ...reminder };
    await tx.reminderResult.upsert({ where, create: { ...where, ...result }, update: result });
  } else {
    await tx.reminderResult.deleteMany({ where });
  }
}

export function updateReminderSettings(db: Database, settings: ReminderSettings, clock: Clock) {
  return withReminderWrite(db, clock, async (tx, run) => {
    await tx.reminderSetting.update({ where: singleton, data: settings });
    await publishSnapshot(tx, run);
    return settings;
  });
}

export async function readReminderSnapshot(tx: Transaction, now: Date): Promise<ReminderSnapshot> {
  const state = await readRunState(tx);
  if (!state) return { checkedAt: null, officeDate: null, status: "unavailable" };
  return {
    checkedAt: state.checkedAt.toISOString(),
    officeDate: isoDay(state.officeDate),
    status: state.officeDate < officeDate(now) ? "stale" : "current",
  };
}

export function listReminders(
  db: Database,
  { kind, q, partnerId, includeSummary }: z.infer<typeof reminderQuery>,
  clock: Clock,
): Promise<ReminderList> {
  return db.$transaction(async tx => {
    const snapshot = await readReminderSnapshot(tx, clock());
    const base: Omit<ReminderList, "rows"> = { kind, ...snapshot };
    if (includeSummary) {
      const { leadDays } = await getReminderSettings(tx);
      const counts = snapshot.status === "unavailable" ? null : await tx.reminderResult.groupBy({
        by: ["kind"], _count: { _all: true },
      });
      base.summary = {
        leadDays,
        expiring: counts && (counts.find(row => row.kind === "expiring")?._count._all ?? 0),
        expired: counts && (counts.find(row => row.kind === "expired")?._count._all ?? 0),
      };
    }
    if (snapshot.status === "unavailable") return { ...base, rows: [] };
    const term = q.replace(/[\\%_]/g, "\\$&");
    const results = await tx.reminderResult.findMany({
      where: {
        kind,
        deployment: {
          partnerId,
          ...(term && { employee: { OR: [
            { name: { contains: term, mode: "insensitive" } },
            { identifier: { contains: term, mode: "insensitive" } },
          ] } }),
        },
      },
      orderBy: [{ end: "asc" }, { deploymentId: "asc" }],
      include: {
        deployment: {
          select: {
            employee: { select: { id: true, identifier: true, name: true } },
            partner: { select: { id: true, name: true } },
          },
        },
      },
    });
    return {
      ...base,
      rows: results.map(({ deploymentId, daysRemaining, end, deployment: { employee, partner } }) => ({
        deploymentId,
        employeeId: employee.id,
        employeeIdentifier: employee.identifier,
        employeeName: employee.name,
        partnerId: partner.id,
        partnerName: partner.name,
        end: isoDay(end),
        daysRemaining,
      })),
    };
  }, { isolationLevel: "RepeatableRead" });
}
