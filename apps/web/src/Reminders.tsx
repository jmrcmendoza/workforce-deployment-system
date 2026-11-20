import { useState, type FormEvent } from "react";
import {
  maxReminderLeadDays,
  reminderReadGrants,
  type ReminderKind,
  type ReminderList,
  type ReminderSettings,
  type SessionUser,
} from "@wdms/shared";
import { api, message, useResource } from "./api";
import { Button } from "./components/ui/Button";

export function canViewReminders(user: SessionUser) {
  return reminderReadGrants.every(grant => user.grants.includes(grant));
}

const officeTime = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

function ReminderResults({ kind, retry }: { kind: ReminderKind; retry: () => void }) {
  const { value, error } = useResource<ReminderList>("/reminders?kind=" + kind);
  if (error) return (
    <div className="state">
      <p role="alert">{error}</p>
      <Button variant="secondary" onClick={retry}>Retry</Button>
    </div>
  );
  if (!value) return <p className="state" role="status">Loading reminders…</p>;
  if (value.status === "unavailable") return (
    <div className="state">
      <p role="status">Reminders are unavailable until the first successful check.</p>
      <Button variant="secondary" onClick={retry}>Refresh</Button>
    </div>
  );
  const { checkedAt, officeDate, rows } = value;
  return (
    <>
      {rows.length === 0 ? (
        <p className="state">
          {kind === "expiring" ? "No deployments expiring soon" : "No expired deployments"}
          {value.status === "stale" ? " at the last check." : "."}
        </p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Employee</th>
                <th scope="col">Business partner</th>
                <th scope="col">Planned end</th>
                <th scope="col">{kind === "expiring" ? "Days remaining" : "Days overdue"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.deploymentId}>
                  <td>
                    <a className="person" href={"/employees/" + row.employeeId}>{row.employeeName}</a>
                    {" · "}<span className="code">{row.employeeIdentifier}</span>
                  </td>
                  <td><a className="person" href={"/partners/" + row.partnerId}>{row.partnerName}</a></td>
                  <td><time dateTime={row.end}>{row.end}</time></td>
                  <td>{Math.abs(row.daysRemaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer className="reminder-footer">
        <div>
          {value.status === "stale" && <p role="status">Today’s check is pending. Showing results for {officeDate}.</p>}
          <span>Last successful check {checkedAt && <time dateTime={checkedAt}>{officeTime.format(new Date(checkedAt))}</time>} (Manila)</span>
        </div>
        {value.status === "stale" && <Button variant="secondary" onClick={retry}>Refresh</Button>}
      </footer>
    </>
  );
}

function LeadTime({ refresh }: { refresh: () => void }) {
  const { value, error } = useResource<ReminderSettings>("/settings/reminders");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const leadDays = Number(new FormData(event.currentTarget).get("leadDays"));
    setSaving(true);
    setSaveError("");
    setSaved(false);
    try {
      await api<ReminderSettings>("/settings/reminders", "PATCH", { leadDays });
      setSaved(true);
      refresh();
    } catch (error) {
      setSaveError(message(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card reminder-settings" aria-labelledby="reminder-settings-title">
      <h2 id="reminder-settings-title">Reminder settings</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!value && !error && <p role="status">Loading reminder settings…</p>}
      {value && (
        <form onSubmit={save}>
          <div className="reminder-setting-controls">
            <label htmlFor="reminder-lead-days">Lead time in days</label>
            <div className="actions">
              <input id="reminder-lead-days" name="leadDays" type="number" min={0} max={maxReminderLeadDays}
                step={1} defaultValue={value.leadDays} required disabled={saving}
                onChange={() => { setSaved(false); setSaveError(""); }} />
              <Button disabled={saving}>{saving ? "Saving…" : "Save lead time"}</Button>
            </div>
          </div>
          {saveError && <p className="error" role="alert">{saveError}</p>}
          {saved && <p role="status">Lead time saved.</p>}
        </form>
      )}
    </section>
  );
}

export function Reminders({ user }: { user: SessionUser }) {
  const [kind, setKind] = useState<ReminderKind>("expiring");
  const [version, setVersion] = useState(0);
  const canView = canViewReminders(user);
  const canManage = user.grants.includes("monitoring.manage");
  const refresh = () => setVersion(previous => previous + 1);

  return (
    <>
      <div className="title-row"><h1>Contract expiration</h1></div>
      {!canView && !canManage && <section className="card state">You do not have permission to view contract reminders.</section>}
      {canView && (
        <section className="card" aria-label="Contract reminders">
          <div className="tabs" role="group" aria-label="Reminder type">
            <button type="button" aria-pressed={kind === "expiring"} onClick={() => setKind("expiring")}>Expiring soon</button>
            <button type="button" aria-pressed={kind === "expired"} onClick={() => setKind("expired")}>Expired</button>
          </div>
          <ReminderResults key={kind + version} kind={kind} retry={refresh} />
        </section>
      )}
      {canManage && <LeadTime refresh={refresh} />}
    </>
  );
}
