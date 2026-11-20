import type { DashboardSummary } from "@wdms/shared";
import { useResource } from "./api";

const measures = {
  activeEmployees: "Active employees",
  activePartners: "Active business partners",
  activeDeployments: "Active deployments",
  unassignedEmployees: "Unassigned employees",
  expiring: "Assignments nearing expiration",
  expired: "Expired assignments",
} satisfies Partial<Record<keyof DashboardSummary, string>>;
const manilaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const manilaTime = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short",
});

export function Dashboard() {
  const { value, error } = useResource<DashboardSummary>("/dashboard");
  const checkedAt = value?.checkedAt ? new Date(value.checkedAt) : null;
  return (
    <>
      <h1>Dashboard</h1>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : !value ? (
        <p className="card state" role="status">
          Loading dashboard…
        </p>
      ) : (
        <section className="card form" aria-label="Office totals">
          <p>
            Manila office date <time dateTime={value.asOf}>{value.asOf}</time>
          </p>
          <dl className="grid dashboard-totals">
            {(Object.keys(measures) as Array<keyof typeof measures>).map(
              (key) => (
                <div key={key}>
                  <dt>{measures[key]}</dt>
                  <dd>{value[key] ?? "Unavailable"}</dd>
                </div>
              ),
            )}
          </dl>
          {checkedAt ? (
            <p className="dashboard-check">
              {manilaDay.format(checkedAt) < value.asOf &&
                "Expiration counts are stale. "}
              Last expiration check{" "}
              <time dateTime={checkedAt.toISOString()}>
                {manilaTime.format(checkedAt)} Manila time
              </time>
              .
            </p>
          ) : (
            <p className="dashboard-check">
              The first expiration check is pending.
            </p>
          )}
        </section>
      )}
    </>
  );
}
