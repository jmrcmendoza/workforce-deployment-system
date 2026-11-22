import type { DashboardSummary, SessionUser } from "@wdms/shared";
import { useList } from "./api";
import { canViewReminders, officeTime, ReminderLists } from "./Reminders";
import { formatDay, officeDay } from "./officeDates";
import { Button } from "./components/ui/Button";
import { Skeleton } from "./components/ui/Skeleton";

const measures = {
  activeEmployees: "Active employees",
  activePartners: "Active partners",
  activeDeployments: "Active deployments",
  unassignedEmployees: "Unassigned employees",
  expiring: "Expiring soon",
  expired: "Expired",
} satisfies Partial<Record<keyof DashboardSummary, string>>;

export function Dashboard({ user }: { user: SessionUser }) {
  const { value, error, updating, retry } = useList<DashboardSummary>("/dashboard");
  const lastCheck = value?.checkedAt ? new Date(value.checkedAt) : null;
  const stale = lastCheck && value && officeDay(lastCheck) < value.asOf;
  const hasFollowUp = canViewReminders(user);
  return <>
    <div className="title-row dashboard-heading">
      <h1 tabIndex={-1} data-results-heading>Dashboard</h1>
      {value && <p className="muted"><time dateTime={value.asOf}>{formatDay(value.asOf)}</time> · Manila office</p>}
    </div>
    {error && <div className="list-feedback" role="alert"><p>{error}</p><Button type="button" variant="secondary" onClick={retry}>Retry</Button></div>}
    {updating && <p className="sr-only" role="status">Loading dashboard…</p>}
    {(value || updating) && <section className="dashboard-summary" aria-label="Office totals" aria-busy={updating}>
      <dl className="dashboard-totals">
        {(Object.keys(measures) as Array<keyof typeof measures>).map(key => (
          <div className={"card dashboard-tile dashboard-tile-" + key} key={key}>
            <dt>{measures[key]}</dt>
            <dd>{updating && !value ? <Skeleton className="tile-placeholder" /> : value?.[key] ?? "Unavailable"}</dd>
          </div>
        ))}
      </dl>
      {value && (!hasFollowUp || stale || !lastCheck) && <p className="dashboard-check">
        {lastCheck ? <>
          {stale && "Expiration counts are from the last successful check. "}
          Last check <time dateTime={lastCheck.toISOString()}>{officeTime.format(lastCheck)}</time> · Manila
        </> : "The first expiration check is pending."}
      </p>}
    </section>}
    {hasFollowUp && <ReminderLists />}
  </>;
}
