import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { statuses, type PartnerPlacement } from "@wdms/shared";
import type { Database } from "./db.ts";
import {
  assignmentStatus,
  officeDate,
  outstandingDeployments,
} from "./deployment-dates.ts";

const contact = (validator: z.ZodString) =>
  z
    .union([validator, z.literal(""), z.null()])
    .transform((v) => v || null)
    .optional();
export const partnerFields = z
  .object({
    name: z.string().trim().min(1).max(200),
    status: z.enum(statuses).default("Active"),
    contactName: contact(z.string().trim().max(200)),
    phone: contact(z.string().trim().max(40)),
    email: contact(z.string().trim().email().max(254)),
  })
  .strict();
export const partnerChanges = partnerFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Supply at least one field.");
export async function updatePartner(
  db: Database,
  id: string,
  data: z.infer<typeof partnerChanges>,
) {
  return db.$transaction(
    async (tx) => {
      if (data.status === "Inactive") {
        await tx.$queryRaw`SELECT id FROM "Partner" WHERE id = ${id}::uuid FOR UPDATE`;
        const outstanding = await tx.deployment.findFirst({
          where: { partnerId: id, ...outstandingDeployments() },
          select: { id: true },
        });
        if (outstanding)
          throw new HTTPException(409, {
            message:
              "Resolve current or upcoming deployments before deactivating this partner.",
          });
      }
      return tx.partner.update({ where: { id }, data });
    },
    { isolationLevel: "ReadCommitted" },
  );
}
export async function partnerRoster(
  db: Database,
  id: string,
): Promise<PartnerPlacement[]> {
  await db.partner.findUniqueOrThrow({ where: { id }, select: { id: true } });
  const today = officeDate();
  const rows = await db.deployment.findMany({
    where: {
      partnerId: id,
      start: { lte: today },
      ...outstandingDeployments(today),
    },
    include: { employee: { select: { identifier: true, name: true } } },
    orderBy: [{ employee: { name: "asc" } }, { id: "asc" }],
  });
  const day = (date: Date) => date.toISOString().slice(0, 10);
  return rows.map((row) => ({
    id: row.id,
    employeeId: row.employeeId,
    identifier: row.employee.identifier,
    name: row.employee.name,
    start: day(row.start),
    end: day(row.end),
    completedOn: row.completedOn && day(row.completedOn),
    status: assignmentStatus(row, today),
  }));
}
