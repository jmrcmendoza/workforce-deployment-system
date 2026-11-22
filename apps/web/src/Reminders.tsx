import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Search, Settings } from "lucide-react";
import { maxReminderLeadDays, reminderReadGrants, type Partner, type ReminderList, type ReminderSettings, type SessionUser } from "@wdms/shared";
import { api, useList, writeMessage } from "./api";
import { reminderRules, useFilters } from "./listFilters";
import { formatDay } from "./officeDates";
import { Button } from "./components/ui/Button";
import { Dialog } from "./components/ui/Dialog";
import { FilterChips, ListFeedback, type Chip } from "./components/ui/ListFeedback";
import { Select } from "./components/ui/Select";
import { LoadingSkeleton, Skeleton, TableSkeleton } from "./components/ui/Skeleton";

export function canViewReminders(user: SessionUser) {
  return reminderReadGrants.every(grant => user.grants.includes(grant));
}

export const officeTime = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila",
});

export function ReminderLists({ revision = 0, showQueue = false, onSnapshot }: {
  revision?: number;
  showQueue?: boolean;
  onSnapshot?: (checkedAt: string | null) => void;
}) {
  const filters = useFilters(reminderRules);
  const { q, partnerId } = filters.values;
  const kind = filters.values.kind === "expired" ? "expired" : "expiring";
  const query = new URLSearchParams({ kind });
  if (q) query.set("q", q);
  if (partnerId) query.set("partnerId", partnerId);
  if (showQueue) query.set("includeSummary", "1");
  const list = useList<ReminderList>("/reminders?" + query, revision);
  const partners = useList<Partner[]>("/partners");
  const snapshot = list.value;
  const checkedAt = snapshot?.checkedAt;
  const summary = snapshot?.summary;
  const ready = !list.updating && !list.error;
  const expired = kind === "expired";

  useEffect(() => {
    if (ready && checkedAt !== undefined) onSnapshot?.(checkedAt);
  }, [ready, checkedAt, revision, onSnapshot]);

  const chips: Chip[] = [];
  const selectedPartner = partners.value?.find(partner => partner.id === partnerId);
  if (q) chips.push({ key: "q", label: "Search · " + q });
  if (partnerId) chips.push({ key: "partnerId", label: "Partner · " + (selectedPartner?.name ?? (partners.updating ? "Loading…" : "Unavailable")) });
  function clear() {
    filters.filter(filters.values.kind ? { kind } : {});
  }

  const window = summary?.leadDays;
  const emptyQueue = expired ? "No expired assignments" :
    window === 0 ? "No assignments expiring today" :
      window === undefined ? "No assignments expiring soon" : "No assignments expiring in the next " + window + (window === 1 ? " day" : " days");
  const previous = !ready && Boolean(snapshot);
  const unavailable = ready && snapshot?.status === "unavailable";
  const stale = snapshot?.status === "stale";
  const rows = snapshot?.rows ?? [];
  const overdueRows = snapshot?.kind === "expired";

  return <section className={showQueue ? "reminder-lists reminder-queue" : "reminder-lists dashboard-follow-up"} aria-labelledby={showQueue ? "workspace-content-title" : "reminder-lists-title"}>
    {showQueue ? <>
      {window !== undefined && <p className="muted reminder-window">Reminder window · {window} {window === 1 ? "day" : "days"}</p>}
      <div className="queue-tabs" role="group" aria-label="Expiration status">
        <button type="button" aria-pressed={!expired} onClick={() => filters.select("kind", "expiring")}>Expiring soon {summary && <span>{summary.expiring ?? "—"}</span>}</button>
        <button type="button" aria-pressed={expired} onClick={() => filters.select("kind", "expired")}>Expired {summary && <span>{summary.expired ?? "—"}</span>}</button>
      </div>
    </> : <div className="title-row">
      <h2 id="reminder-lists-title">Assignments by expiration status</h2>
      {checkedAt && !previous && !stale && <p className="muted">Last check <time dateTime={checkedAt}>{officeTime.format(new Date(checkedAt))}</time> · Manila</p>}
    </div>}
    <div className="toolbar list-toolbar">
      {!showQueue && <Select className="toolbar-select" aria-label="Expiration status" value={kind} onChange={event => filters.select("kind", event.target.value)}>
        <option value="expiring">Expiring soon</option><option value="expired">Expired</option>
      </Select>}
      <label className="search"><span className="sr-only">Search employee name or identifier</span><Search aria-hidden="true" size={17} />
        <input name="q" type="search" placeholder="Search name or identifier" maxLength={200} value={filters.search}
          onChange={event => filters.typeSearch(event.target.value)} />
      </label>
      {partners.updating && !partners.value ? <div className="toolbar-select toolbar-select-partner">
        <LoadingSkeleton label="Loading business partners…"><Skeleton className="skeleton-control" /></LoadingSkeleton>
      </div> : <Select className="toolbar-select toolbar-select-partner" aria-label="Business partner" value={partnerId ?? ""} onChange={event => filters.select("partnerId", event.target.value)}>
        <option value="">Business partner</option>
        {partnerId && !selectedPartner && <option value={partnerId}>Selected partner unavailable</option>}
        {partners.value?.map(partner => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
      </Select>}
    </div>
    {filters.invalid && <p className="list-feedback" role="status">Some filters could not be restored from this address.</p>}
    {partners.error && <div className="list-feedback" role="alert">Business partner filter unavailable. <Button variant="secondary" onClick={partners.retry}>Retry</Button></div>}
    <FilterChips chips={chips} remove={filters.remove} clear={clear} />
    <ListFeedback updating={list.updating} error={list.error} count={snapshot?.status === "unavailable" || stale ? undefined : snapshot?.rows.length}
      label="assignment" filtered={Boolean(chips.length)} retry={list.retry} clear={clear} empty={emptyQueue} />
    {list.updating && !snapshot && <div className="card">
      <TableSkeleton columns={["Employee", "Business partner", "Planned end", expired ? "Time overdue" : "Time remaining"]} />
    </div>}
    {unavailable && <div className="card state"><h2>Reminders unavailable</h2><p>The first successful check is pending.</p>
      <Button type="button" variant="secondary" onClick={list.retry}>Refresh</Button>
    </div>}
    {stale && ready && rows.length === 0 && <div className="card state"><h2>No matching assignments at the last check</h2>
      {chips.length > 0 && <Button type="button" variant="secondary" onClick={clear}>Clear filters</Button>}
    </div>}
    {rows.length > 0 && <div className="card">
      <table className="responsive-records">
        <thead><tr><th scope="col">Employee</th><th scope="col">Business partner</th><th scope="col">Planned end</th>
          <th scope="col">{overdueRows ? "Time overdue" : "Time remaining"}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.deploymentId}>
          <td data-label="Employee"><div><a className="person" href={"/employees/" + row.employeeId}>{row.employeeName}</a> <span className="code">· {row.employeeIdentifier}</span></div></td>
          <td data-label="Business partner"><a className="person" href={"/partners/" + row.partnerId}>{row.partnerName}</a></td>
          <td data-label="Planned end"><time dateTime={row.end}>{formatDay(row.end)}</time></td>
          <td data-label={overdueRows ? "Time overdue" : "Time remaining"}>{row.daysRemaining === 0 ? "Due today" :
            Math.abs(row.daysRemaining) + (Math.abs(row.daysRemaining) === 1 ? " day" : " days")}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {checkedAt && (showQueue || previous || stale) && <div className="reminder-check">
      <div>
        {stale && <p>Today’s check is pending. Showing the last successful check for {snapshot.officeDate && formatDay(snapshot.officeDate)}.</p>}
        <span>{previous ? "Previous results · " : ""}Last successful check <time dateTime={checkedAt}>{officeTime.format(new Date(checkedAt))}</time> · Manila</span>
      </div>
      {stale && ready && <Button type="button" variant="secondary" onClick={list.retry}>Refresh</Button>}
    </div>}
  </section>;
}

function LeadTime({ onClose, onSave }: { onClose: () => void; onSave: (settings: ReminderSettings) => void }) {
  const settings = useList<ReminderSettings>("/settings/reminders");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const data = new FormData(event.currentTarget);
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      onSave(await api<ReminderSettings>("/settings/reminders", "PATCH", { leadDays: Number(data.get("leadDays")) }));
    } catch (error) {
      setError(writeMessage(error));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return <Dialog title="Reminder settings" description="Saving the reminder window runs a new check." pending={pending} formReady={Boolean(settings.value)} onClose={onClose}>{cancel =>
    <form className="dialog-form" onSubmit={save}>
      <div className="dialog-body stack">
        {settings.updating && !settings.value && <LoadingSkeleton label="Loading reminder settings…">
          <div className="skeleton-field"><Skeleton className="skeleton-value" /><Skeleton className="skeleton-control" /></div>
        </LoadingSkeleton>}
        {settings.error && <div role="alert"><p>{settings.error}</p><Button type="button" variant="secondary" onClick={settings.retry}>Retry</Button></div>}
        {settings.value && <label>Lead time in days
          <input name="leadDays" type="number" min={0} max={maxReminderLeadDays} step={1} defaultValue={settings.value.leadDays} required />
        </label>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="dialog-actions">
        <Button type="button" variant="secondary" onClick={cancel} disabled={pending}>Cancel</Button>
        <Button disabled={pending || !settings.value}>{pending ? "Saving…" : "Save changes"}</Button>
      </div>
    </form>}
  </Dialog>;
}

export function Reminders({ user }: { user: SessionUser }) {
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [receipt, setReceipt] = useState<{ days: number; checkedAt?: string }>();
  const canView = canViewReminders(user);
  const canManage = user.grants.includes("monitoring.manage");
  const confirmCheck = useCallback((checkedAt: string | null) => {
    if (checkedAt) setReceipt(previous => previous && !previous.checkedAt ? { ...previous, checkedAt } : previous);
  }, []);

  return <>
    <div className="title-row"><h1 id="workspace-content-title" tabIndex={-1} data-results-heading>Contract expiration</h1>
      {canManage && <Button onClick={event => { event.currentTarget.focus(); setEditing(true); }}><Settings size={16} aria-hidden="true" /> Reminder settings</Button>}
    </div>
    {receipt && <p className="receipt" role="status">
      Reminder window saved · {receipt.days} {receipt.days === 1 ? "day" : "days"}.
      {receipt.checkedAt && <> Last successful check {officeTime.format(new Date(receipt.checkedAt))} · Manila.</>}
    </p>}
    {canView && <ReminderLists revision={version} showQueue onSnapshot={confirmCheck} />}
    {editing && <LeadTime onClose={() => setEditing(false)} onSave={settings => {
      setReceipt({ days: settings.leadDays });
      setEditing(false);
      setVersion(value => value + 1);
    }} />}
  </>;
}
