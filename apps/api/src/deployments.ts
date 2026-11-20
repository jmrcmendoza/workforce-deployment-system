import { z } from "zod";
import { HTTPException } from "hono/http-exception";
import { deploymentStatuses, type Deployment } from "@wdms/shared";
import type { Database } from "./db.ts";
import { officeDate, assignmentStatus } from "./deployment-dates.ts";
import { refreshDeploymentReminder, systemClock, withReminderWrite, type Clock } from "./expiration.ts";

export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Use a valid YYYY-MM-DD date.");
const dates = z.object({ start: dateOnly, end: dateOnly, notes: z.string().trim().max(4000).nullable().optional() });
export const booking = dates.extend({ employeeId: z.string().uuid(), partnerId: z.string().uuid() }).strict()
  .refine(v => v.start <= v.end, "End must be on or after start.");
export const editBooking = dates.partial().strict().refine(v => Object.keys(v).length > 0, "Supply at least one field.");
export const completion = z.object({ completedOn: dateOnly }).strict();
export const deploymentFilters = z.object({
  employeeId: z.string().uuid().optional(), partnerId: z.string().uuid().optional(),
  status: z.enum(deploymentStatuses).optional(), from: dateOnly.optional(), to: dateOnly.optional(),
}).strict().refine(v => !v.from || !v.to || v.from <= v.to, "Invalid date range.");
const asDate = (value: string) => new Date(value + "T00:00:00Z");
const day = (value: Date) => value.toISOString().slice(0, 10);
export function serializeDeployment(row: { id: string; employeeId: string; partnerId: string; start: Date; end: Date; completedOn: Date | null; notes: string | null; employee: {name: string}; partner: {name: string} }, today = officeDate()): Deployment {
  return { id: row.id, employeeId: row.employeeId, partnerId: row.partnerId, employee: row.employee.name, partner: row.partner.name,
    start: day(row.start), end: day(row.end), completedOn: row.completedOn && day(row.completedOn), notes: row.notes, status: assignmentStatus(row, today) };
}
const include = { employee: true, partner: true } as const;
export async function listDeployments(db: Database, filters: z.infer<typeof deploymentFilters>) {
  const rows = await db.deployment.findMany({ where: { employeeId: filters.employeeId, partnerId: filters.partnerId,
    start: filters.to ? { lte: asDate(filters.to) } : undefined,
    ...(filters.from && { OR: [{ completedOn: { gte: asDate(filters.from) } }, { completedOn: null, end: { gte: asDate(filters.from) } }] }),
  }, include, orderBy: [{ start: "desc" }, { id: "asc" }] });
  const today = officeDate();
  return rows.map(row => serializeDeployment(row, today)).filter(row => !filters.status || row.status === filters.status);
}
export async function createDeployment(db: Database, input: z.infer<typeof booking>, clock: Clock = systemClock) {
  return withReminderWrite(db, clock, async (tx, run) => {
    await tx.$queryRaw`SELECT id FROM "Employee" WHERE id = ${input.employeeId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Partner" WHERE id = ${input.partnerId}::uuid FOR UPDATE`;
    const employee = await tx.employee.findUnique({ where: { id: input.employeeId } });
    const partner = await tx.partner.findUnique({ where: { id: input.partnerId } });
    if (!employee || !partner) throw new HTTPException(404, { message: "Employee or partner not found." });
    if (employee.status !== "Active" || partner.status !== "Active") throw new HTTPException(409, { message: "Choose an active employee and partner." });
    const row = await tx.deployment.create({ data: { ...input, start: asDate(input.start), end: asDate(input.end) }, include });
    await refreshDeploymentReminder(tx, run, row);
    return serializeDeployment(row, run.officeToday);
  });
}
export async function changeDeployment(db: Database, id: string, input: z.infer<typeof editBooking> | z.infer<typeof completion>, clock: Clock = systemClock) {
  return withReminderWrite(db, clock, async (tx, run) => {
    await tx.$queryRaw`SELECT id FROM "Deployment" WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.deployment.findUniqueOrThrow({ where: { id }, include });
    if ("completedOn" in input) {
      if (row.completedOn) {
        if (day(row.completedOn) === input.completedOn) return serializeDeployment(row, run.officeToday);
        throw new HTTPException(409, { message: "Completion is already recorded." });
      }
      const actual = asDate(input.completedOn);
      if (actual < row.start || actual > row.end || actual >= run.officeToday) throw new HTTPException(400, { message: "Completion must be within the planned period and before today." });
      const completed = await tx.deployment.update({ where: { id }, data: { completedOn: actual }, include });
      await refreshDeploymentReminder(tx, run, completed);
      return serializeDeployment(completed, run.officeToday);
    }
    if (row.completedOn) throw new HTTPException(409, { message: "Completed deployments cannot be edited." });
    const start = input.start ? asDate(input.start) : row.start;
    const end = input.end ? asDate(input.end) : row.end;
    if (end < start) throw new HTTPException(400, { message: "End must be on or after start." });
    const edited = await tx.deployment.update({ where: { id }, data: {
      ...(input.start && { start }), ...(input.end && { end }), ...(input.notes !== undefined && { notes: input.notes }),
    }, include });
    if (input.start || input.end) await refreshDeploymentReminder(tx, run, edited);
    return serializeDeployment(edited, run.officeToday);
  });
}
