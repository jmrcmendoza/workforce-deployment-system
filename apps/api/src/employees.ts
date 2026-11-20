import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { statuses, type Assignment } from "@wdms/shared";
import type { Database } from "./db.ts";

const contact = (validator: z.ZodString) => z.union([validator, z.literal(""), z.null()])
  .transform(value => value || null).optional();
export const fields = z.object({
  identifier: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(200),
  email: contact(z.string().trim().email().max(254)),
  phone: contact(z.string().trim().max(40)),
  status: z.enum(statuses),
}).strict();
export const changes = fields.partial().refine(value => Object.keys(value).length > 0, "Supply at least one field.");
export const statusChange = fields.pick({ status: true });
export const filters = z.object({ q: z.string().trim().max(200).default(""), status: z.enum(statuses).optional() }).strict();

function officeDate() {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return new Date(date + "T00:00:00Z");
}

export function listEmployees(db: Database, { q, status }: z.infer<typeof filters>) {
  // PostgreSQL LIKE treats these three characters specially. Search for literal user text.
  const term = q.replace(/[\\%_]/g, "\\$&");
  const contains = { contains: term, mode: "insensitive" as const };
  return db.employee.findMany({
    where: { status, ...(q && { OR: [{ identifier: contains }, { name: contains }] }) },
    orderBy: [{ name: "asc" }, { identifier: "asc" }],
  });
}

export async function updateEmployee(db: Database, id: string, data: z.infer<typeof changes>) {
  return db.$transaction(async tx => {
    if (data.status === "Inactive") {
      // The booking trigger locks the same row. Read bookings after acquiring the lock.
      await tx.$queryRaw`SELECT id FROM "Employee" WHERE id = ${id}::uuid FOR UPDATE`;
      const today = officeDate();
      const outstanding = await tx.deployment.findFirst({
        where: { employeeId: id, OR: [
          { completedOn: null, end: { gte: today } },
          { completedOn: { gte: today } },
        ] }, select: { id: true },
      });
      if (outstanding) throw new HTTPException(409, { message: "Resolve current or upcoming deployments before deactivating this employee." });
    }
    return tx.employee.update({ where: { id }, data });
  }, { isolationLevel: "ReadCommitted" });
}

export async function assignmentHistory(db: Database, id: string): Promise<Assignment[]> {
  await db.employee.findUniqueOrThrow({ where: { id }, select: { id: true } });
  const rows = await db.deployment.findMany({ where: { employeeId: id }, include: { partner: true },
    orderBy: [{ start: "desc" }, { id: "asc" }] });
  const today = officeDate();
  const day = (date: Date) => date.toISOString().slice(0, 10);
  return rows.map(row => ({
    id: row.id, partner: row.partner.name, start: day(row.start), end: day(row.end),
    completedOn: row.completedOn && day(row.completedOn),
    status: row.completedOn && row.completedOn < today ? "Completed" : row.start > today ? "Upcoming" : row.end < today ? "Expired" : "Active",
  }));
}
