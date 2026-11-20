import type { DashboardSummary } from "@wdms/shared";
import type { Prisma } from "../generated/prisma/client.ts";
import type { Database } from "./db.ts";
import { officeDate } from "./deployment-dates.ts";
import { readReminderSnapshot, type Clock } from "./expiration.ts";

export function readDashboard(
  db: Database,
  clock: Clock,
): Promise<DashboardSummary> {
  return db.$transaction(
    async (tx) => {
      const now = clock();
      const today = officeDate(now);
      const activeDeployment: Prisma.DeploymentWhereInput = {
        start: { lte: today },
        end: { gte: today },
        OR: [{ completedOn: null }, { completedOn: { gte: today } }],
      };
      const [
        activeEmployees,
        activePartners,
        activeDeployments,
        unassignedEmployees,
        snapshot,
      ] = await Promise.all([
        tx.employee.count({ where: { status: "Active" } }),
        tx.partner.count({ where: { status: "Active" } }),
        tx.deployment.count({ where: activeDeployment }),
        tx.employee.count({
          where: { status: "Active", deployments: { none: activeDeployment } },
        }),
        readReminderSnapshot(tx, now),
      ]);
      const reminders =
        snapshot.checkedAt === null
          ? null
          : await tx.reminderResult.groupBy({
              by: ["kind"],
              _count: { _all: true },
            });
      return {
        asOf: today.toISOString().slice(0, 10),
        checkedAt: snapshot.checkedAt,
        activeEmployees,
        activePartners,
        activeDeployments,
        unassignedEmployees,
        expiring:
          reminders &&
          (reminders.find((row) => row.kind === "expiring")?._count._all ?? 0),
        expired:
          reminders &&
          (reminders.find((row) => row.kind === "expired")?._count._all ?? 0),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
