import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import {
  defaultReceivableStatus, receivableReadGrants, receivableStatuses, type Partner, type PartnerReceivableSummary,
  type ReceivableActivity, type ReceivableDetail, type ReceivableRegister, type ReceivableRow,
  type ReceivableStatus, type SessionUser,
} from "@wdms/shared";
import { api, ApiError, useList, writeMessage } from "./api";
import { Button, buttonClass } from "./components/ui/Button";
import { DateField } from "./components/ui/DateField";
import { Dialog } from "./components/ui/Dialog";
import { FilterPanel } from "./components/ui/FilterPanel";
import { FilterChips, ListFeedback, type Chip } from "./components/ui/ListFeedback";
import { Select } from "./components/ui/Select";
import { RecordSkeleton, TableSkeleton } from "./components/ui/Skeleton";
import { filterParams, parseFilters, receivableRules, useFilters, type Filters } from "./listFilters";
import { formatDay, officeDay, parseDateInput } from "./officeDates";
import { navigateWorkspace } from "./workspaceNavigation";

const root = "/receivables";
const columns = ["Business partner", "Receivable", "Billing date", "Due date", "Original amount", "Outstanding", "Status"];
const statusLabels: Record<ReceivableStatus, string> = {
  all: "All statuses", open: "Open", unpaid: "Unpaid", partially_paid: "Partially paid", settled: "Settled",
  draft: "Draft", discarded: "Discarded", voided: "Voided",
};
const dueLabels: Record<string, string> = { before_today: "Before today", today_or_later: "Today or later" };
const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const timestamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

export const canViewReceivables = (user: SessionUser) => receivableReadGrants.every(grant => user.grants.includes(grant));

function peso(value: string) {
  const [whole, fraction] = value.split(".");
  return currency.formatToParts(BigInt(whole)).map(part => part.type === "fraction" ? fraction : part.value).join("");
}

function dueDay(value: string) {
  return <time dateTime={value}>{formatDay(value)}</time>;
}

function backToRegister() {
  const query = filterParams(receivableRules, parseFilters(location.search, receivableRules).values).toString();
  return query ? root + "?" + query : root;
}

function Status({ row }: { row: ReceivableRow }) {
  return <div className="receivable-status">
    <span className={"badge" + (row.settlement === "Settled" ? " completed" : "")}>{row.settlement ?? row.state}</span>
    {row.overdue && <span className="badge expired">Past due</span>}
  </div>;
}

function PartnerOptions({ rows, selected, required }: { rows: Partner[]; selected?: string; required?: boolean }) {
  return <>
    <option value="">{required ? "Select a business partner" : "All business partners"}</option>
    {selected && !rows.some(row => row.id === selected) && <option value={selected}>Selected partner</option>}
    {rows.map(row => <option key={row.id} value={row.id}>{row.name}{row.status === "Inactive" ? " (Inactive)" : ""}</option>)}
  </>;
}

function RegisterFilters({ values, partners, apply }: { values: Filters; partners: Partner[]; apply: (filters: Filters) => void }) {
  const id = useId();
  const [partnerId, setPartnerId] = useState(values.partnerId ?? "");
  const [dueMode, setDueMode] = useState(values.dueWindow ?? (values.dueFrom || values.dueTo ? "custom" : ""));
  const [from, setFrom] = useState(values.dueFrom ? formatDay(values.dueFrom) : "");
  const [to, setTo] = useState(values.dueTo ? formatDay(values.dueTo) : "");
  const [problem, setProblem] = useState<{ field: string; message: string }>();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const status = String(data.get("status"));
    const next = { partnerId, status: status === defaultReceivableStatus ? "" : status };
    if (dueMode !== "custom") {
      apply({ ...next, dueWindow: dueMode });
      return;
    }
    const dueFrom = parseDateInput(from);
    const dueTo = parseDateInput(to);
    const error = from.trim() && !dueFrom ? { field: "dueFrom", message: "Enter a valid Due from date." }
      : to.trim() && !dueTo ? { field: "dueTo", message: "Enter a valid Due to date." }
      : dueFrom && dueTo && dueFrom > dueTo ? { field: "dueTo", message: "Due to must be on or after Due from." } : undefined;
    if (error) {
      setProblem(error);
      form.querySelector<HTMLInputElement>(`[name=${error.field}]`)?.focus();
      return;
    }
    apply({ ...next, dueFrom: dueFrom ?? "", dueTo: dueTo ?? "" });
  }
  return <form className="filter-panel-form" onSubmit={submit} onChange={() => setProblem(undefined)}>
    <div className="filter-panel-body stack">
      <div className="receivable-field">
        <label htmlFor={id + "-partner"}>Business partner</label>
        <Select id={id + "-partner"} value={partnerId} onChange={event => setPartnerId(event.target.value)}>
          <PartnerOptions rows={partners} selected={partnerId} />
        </Select>
      </div>
      <div className="receivable-field">
        <label htmlFor={id + "-status"}>Status</label>
        <Select id={id + "-status"} name="status" defaultValue={values.status ?? defaultReceivableStatus}>
          {receivableStatuses.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
        </Select>
      </div>
      <div className="receivable-field">
        <label htmlFor={id + "-due-date"}>Due date</label>
        <Select id={id + "-due-date"} value={dueMode} onChange={event => setDueMode(event.target.value)}>
          <option value="">Any date</option>
          {Object.entries(dueLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          <option value="custom">Custom range</option>
        </Select>
      </div>
      {dueMode === "custom" && <div className="grid">
        <DateField name="dueFrom" label="Due from" value={from} onChange={setFrom} errorId={problem?.field === "dueFrom" ? "receivable-filter-error" : undefined} />
        <DateField name="dueTo" label="Due to" value={to} onChange={setTo} min={parseDateInput(from)} errorId={problem?.field === "dueTo" ? "receivable-filter-error" : undefined} />
      </div>}
      {problem && <p id="receivable-filter-error" className="field-error" role="alert">{problem.message}</p>}
    </div>
    <div className="filter-panel-actions"><Button type="button" variant="secondary" onClick={() => apply({})}>Clear filters</Button><Button>Apply filters</Button></div>
  </form>;
}

function Register({ user }: { user: SessionUser }) {
  const { values, invalid, filter } = useFilters(receivableRules);
  const { page: _page, ...active } = values;
  const query = filterParams(receivableRules, values).toString();
  const suffix = query ? "?" + query : "";
  const partners = useList<Partner[]>("/partners");
  const list = useList<ReceivableRegister>(root + suffix);
  const page = list.value?.page ?? 1;
  const pages = list.value ? Math.max(1, Math.ceil(list.value.total / list.value.pageSize)) : 1;
  const selected = partners.value?.find(row => row.id === active.partnerId);
  const chips: Chip[] = [];
  if (active.partnerId) chips.push({ key: "partnerId", label: selected?.name ?? "Selected partner" });
  if (active.status && active.status !== defaultReceivableStatus) chips.push({ key: "status", label: statusLabels[active.status as ReceivableStatus] });
  if (active.dueWindow) chips.push({ key: "dueWindow", label: dueLabels[active.dueWindow] });
  if (active.dueFrom) chips.push({ key: "dueFrom", label: "Due from " + formatDay(active.dueFrom) });
  if (active.dueTo) chips.push({ key: "dueTo", label: "Due to " + formatDay(active.dueTo) });
  const setPage = (next: number) => filter({ ...active, page: next === 1 ? "" : String(next) });

  return <>
    <div className="title-row"><h1 data-results-heading tabIndex={-1}>Receivables</h1>
      {user.grants.includes("receivable.create") && <a className={buttonClass()} href={root + "/new" + suffix}><Plus size={17} aria-hidden="true" /> Create draft</a>}
    </div>
    <div className="receivable-actions">
      <FilterPanel count={chips.length}>{close => <RegisterFilters values={active} partners={partners.value ?? []} apply={next => { filter(next); close(); }} />}</FilterPanel>
      <FilterChips chips={chips} remove={key => filter({ ...active, [key]: "" })} clear={() => filter({})} />
    </div>
    {invalid && <p className="muted">Some filters in this link were invalid.</p>}
    {partners.error && <p className="error" role="alert">{partners.error} <Button type="button" variant="secondary" onClick={partners.retry}>Retry partners</Button></p>}
    <ListFeedback updating={list.updating} error={list.error} count={list.value?.total} label="receivable" filtered={chips.length > 0}
      retry={list.retry} clear={() => filter({})} />
    {list.updating && !list.value && <div className="card"><TableSkeleton columns={columns} /></div>}
    {!!list.value?.rows.length && <div className="card" aria-busy={list.updating}><table className="responsive-records">
      <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{list.value.rows.map(row => <tr key={row.id}>
        <td data-label="Business partner">{row.partnerName}{row.partnerStatus === "Inactive" && <small className="muted"> (Inactive)</small>}</td>
        <td data-label="Receivable"><a className="person" href={root + "/" + row.id + suffix}>{row.reference ?? row.description}</a></td>
        <td data-label="Billing date">{dueDay(row.billingDate)}</td><td data-label="Due date">{dueDay(row.dueDate)}</td>
        <td data-label="Original amount">{peso(row.amount)}</td><td data-label="Outstanding">{peso(row.outstanding)}</td>
        <td data-label="Status"><Status row={row} /></td>
      </tr>)}</tbody>
    </table></div>}
    {list.value && (pages > 1 || page > 1) && <nav className="receivable-actions receivable-pagination" aria-label="Receivable pages">
      <Button type="button" variant="secondary" onClick={() => setPage(Math.min(page - 1, pages))} disabled={page <= 1 || list.updating}>Previous</Button>
      <span>{page > pages ? "This page is empty" : `Page ${page} of ${pages}`}</span>
      <Button type="button" variant="secondary" onClick={() => setPage(page + 1)} disabled={page >= pages || list.updating}>Next</Button>
    </nav>}
  </>;
}

type Submission = { path: string; method: "POST" | "PATCH"; body: object; key?: string };

function useSave(onSaved: (id: string) => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<Submission>();
  const submitting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function send(request: Submission) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>(request.path, request.method, request.body, undefined,
        request.key ? { "Idempotency-Key": request.key } : undefined);
      if (!mounted.current) return;
      setRetry(undefined);
      onSaved(id);
    } catch (problem) {
      if (!mounted.current) return;
      const ambiguous = request.key && (!(problem instanceof ApiError) || problem.status >= 500);
      setRetry(ambiguous ? request : undefined);
      setError(ambiguous ? "The save could not be confirmed. Retry this submission or check the current records before starting another." : writeMessage(problem));
    } finally {
      submitting.current = false;
      if (mounted.current) setPending(false);
    }
  }

  function submit(path: string, method: Submission["method"], body: object) {
    if (retry) return;
    const key = method === "POST" ? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("") : undefined;
    void send({ path, method, body, key });
  }
  return { submit, pending, error, setError, retry: retry && (() => void send(retry)) };
}

function SaveButton({ save, label }: { save: ReturnType<typeof useSave>; label: string }) {
  return save.retry ? <Button type="button" onClick={save.retry} disabled={save.pending}>{save.pending ? "Saving…" : "Retry submission"}</Button>
    : <Button disabled={save.pending}>{save.pending ? "Saving…" : label}</Button>;
}

function DraftForm({ row }: { row?: ReceivableDetail }) {
  const partnerField = useId();
  const [partner, setPartner] = useState(() => parseFilters(location.search, receivableRules).values.partnerId ?? "");
  const list = useList<Partner[]>(row ? null : "/partners");
  const back = row ? root + "/" + row.id + location.search : backToRegister();
  const [dates, setDates] = useState({
    billingDate: formatDay(row?.billingDate ?? officeDay()), dueDate: row ? formatDay(row.dueDate) : "",
    serviceFrom: row?.serviceFrom ? formatDay(row.serviceFrom) : "", serviceTo: row?.serviceTo ? formatDay(row.serviceTo) : "",
  });
  const save = useSave(id => navigateWorkspace(root + "/" + id + location.search));
  const fields = { billingDate: "Billing date", dueDate: "Due date", serviceFrom: "Service from", serviceTo: "Service to" };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string | number | null>;
    for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
      const value = parseDateInput(dates[name]);
      if (!value && (dates[name].trim() || name === "billingDate" || name === "dueDate")) {
        save.setError(`Enter a valid ${fields[name].toLowerCase()}.`);
        form.querySelector<HTMLInputElement>(`[name=${name}]`)?.focus();
        return;
      }
      data[name] = value ?? null;
    }
    if (row) data.version = row.version;
    save.submit(row ? root + "/" + row.id : root, row ? "PATCH" : "POST", data);
  }

  return <>
    <a className="back" href={back}><ArrowLeft size={16} aria-hidden="true" /> {row ? "Back to receivable" : "Back to receivables"}</a>
    <h1 tabIndex={-1}>{row ? "Edit receivable draft" : "Create receivable draft"}</h1>
    <form className="card form" onSubmit={submit}>
      <fieldset className="stack" disabled={save.pending || Boolean(save.retry)}>
        {row ? <p>{row.partnerName}</p> : <div className="receivable-field">
          <label htmlFor={partnerField}>Business partner</label>
          <Select id={partnerField} name="partnerId" required value={partner} onChange={event => setPartner(event.target.value)}>
            <PartnerOptions rows={list.value ?? []} selected={partner} required />
          </Select>
        </div>}
        {list.error && <p className="error" role="alert">{list.error} <Button type="button" variant="secondary" onClick={list.retry}>Retry partners</Button></p>}
        <label>Description<input name="description" required maxLength={400} defaultValue={row?.description} /></label>
        <div className="grid">
          <label>Original amount (PHP)<input name="amount" inputMode="decimal" required pattern="[0-9]{1,16}([.][0-9]{1,2})?" defaultValue={row?.amount} /></label>
          <label>Billing reference <small>(optional)</small><input name="reference" maxLength={160} defaultValue={row?.reference ?? ""} /></label>
          {(Object.entries(fields) as [keyof typeof fields, string][]).map(([name, label]) => <DateField key={name} name={name} label={label}
            value={dates[name]} required={name === "billingDate" || name === "dueDate"}
            onChange={value => setDates(previous => ({ ...previous, [name]: value }))} />)}
        </div>
      </fieldset>
      {save.error && <p className="error" role="alert">{save.error}</p>}
      <div className="receivable-actions">
        <a className={buttonClass({ variant: "secondary" })} href={back}>Cancel</a>
        <SaveButton save={save} label={row ? "Save changes" : "Create draft"} />
      </div>
    </form>
  </>;
}

type Action = { kind: "post" | "discard" | "payment" | "adjust" | "void" } | { kind: "reverse"; paymentId: string };
const titles = {
  post: "Post receivable", discard: "Discard draft", payment: "Record payment",
  adjust: "Adjust receivable", void: "Void receivable", reverse: "Reverse payment",
} as const;
const activityLabels: Record<ReceivableActivity["kind"], string> = {
  Created: "Draft created", Edited: "Draft edited", Posted: "Posted", Discarded: "Draft discarded", PaymentRecorded: "Payment recorded",
  PaymentReversed: "Payment reversed", Charge: "Charge adjustment", Credit: "Credit adjustment", Voided: "Voided",
};

function ActionDialog({ row, action, close, refresh }: { row: ReceivableDetail; action: Action; close: () => void; refresh: () => void }) {
  const adjustmentField = useId();
  const [receivedOn, setReceivedOn] = useState(() => formatDay(officeDay()));
  const save = useSave(() => { close(); refresh(); });
  const base = root + "/" + row.id;
  const title = titles[action.kind];
  const payment = action.kind === "reverse" ? row.payments.find(entry => entry.id === action.paymentId) : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (action.kind === "post" || action.kind === "discard") {
      save.submit(base + "/" + action.kind, "POST", { version: row.version });
    } else if (action.kind === "payment") {
      const date = parseDateInput(receivedOn);
      if (!date || date > officeDay()) {
        save.setError("Enter a valid payment date that is today or earlier.");
        return;
      }
      save.submit(base + "/payments", "POST", { amount: data.get("amount"), receivedOn: date, reference: data.get("reference") });
    } else if (action.kind === "adjust") {
      save.submit(base + "/adjustments", "POST", { amount: data.get("amount"), direction: data.get("direction"), reason: data.get("reason") });
    } else {
      const path = action.kind === "reverse" ? base + "/payments/" + action.paymentId + "/reverse" : base + "/void";
      save.submit(path, "POST", { reason: data.get("reason") });
    }
  }

  const requiresReason = action.kind === "adjust" || action.kind === "void" || action.kind === "reverse";
  const requiresAmount = action.kind === "payment" || action.kind === "adjust";
  const dismiss = () => { close(); if (save.error) refresh(); };
  return <Dialog title={title} description={row.partnerName} pending={save.pending} onClose={dismiss}>{cancel =>
    <form className="dialog-form" onSubmit={submit}>
      <div className="dialog-body stack">
        {action.kind === "post" && <p>Post {peso(row.amount)} for {row.description}, due {formatDay(row.dueDate)}.</p>}
        {action.kind === "discard" && <p>Discard the draft for {row.description}.</p>}
        {action.kind === "payment" && <p>{peso(row.outstanding)} outstanding</p>}
        {payment && <p>Reverse the {peso(payment.amount)} payment received {formatDay(payment.receivedOn)}.</p>}
        <fieldset className="stack" disabled={save.pending || Boolean(save.retry)}>
          {action.kind === "adjust" && <div className="receivable-field">
            <label htmlFor={adjustmentField}>Adjustment type</label>
            <Select id={adjustmentField} name="direction"><option value="credit">Credit</option><option value="charge">Additional charge</option></Select>
          </div>}
          {requiresAmount && <label>Amount (PHP)<input name="amount" inputMode="decimal" required pattern="[0-9]{1,16}([.][0-9]{1,2})?" /></label>}
          {action.kind === "payment" && <>
            <DateField name="receivedOn" label="Date received" value={receivedOn} onChange={setReceivedOn} max={officeDay()} required />
            <label>Payment reference <small>(optional)</small><input name="reference" maxLength={160} /></label>
          </>}
          {requiresReason && <label>Reason<textarea name="reason" maxLength={1000} required /></label>}
        </fieldset>
        {save.error && <p className="error" role="alert">{save.error}</p>}
      </div>
      <div className="dialog-actions"><Button type="button" variant="secondary" disabled={save.pending} onClick={cancel}>Cancel</Button><SaveButton save={save} label={title} /></div>
    </form>
  }</Dialog>;
}

function Details({ id, user, editing }: { id: string; user: SessionUser; editing: boolean }) {
  const detail = useList<ReceivableDetail>(root + "/" + id);
  const [action, setAction] = useState<Action>();
  const row = detail.value;
  const back = <a className="back" href={backToRegister()}><ArrowLeft size={16} aria-hidden="true" /> Back to receivables</a>;
  if (detail.error) return <>{back}<div className="error" role="alert">{detail.error} <Button type="button" variant="secondary" onClick={detail.retry}>Retry</Button></div></>;
  if (!row) return <>{back}<RecordSkeleton label="Loading receivable…" fields={6} editing={editing} /></>;
  if (editing) return row.state === "Draft" ? <DraftForm row={row} /> : <>{back}<p className="error" role="alert">This receivable is no longer a draft.</p></>;
  const canEdit = row.state === "Draft" && user.grants.includes("receivable.edit");
  const canPost = row.state === "Draft" && user.grants.includes("receivable.post");
  const canPay = row.state === "Posted" && row.settlement !== "Settled" && user.grants.includes("receivable.payment.record");
  const canCorrect = row.state === "Posted" && user.grants.includes("receivable.correct");
  const partnerAddress = "/partners/" + row.partnerId;
  const openAction = (next: Action) => (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.focus();
    setAction(next);
  };

  return <>
    {back}
    <div className="title-row"><h1 tabIndex={-1}>{row.description}</h1><Status row={row} /></div>
    <section className="card form" aria-busy={detail.updating}>
      <dl className="grid partner-contacts">
        <div><dt>Business partner</dt><dd><a className="person" href={partnerAddress}>{row.partnerName}</a>{row.partnerStatus === "Inactive" && " (Inactive)"}</dd></div>
        <div><dt>Billing reference</dt><dd>{row.reference ?? "—"}</dd></div>
        <div><dt>Billing date</dt><dd>{dueDay(row.billingDate)}</dd></div>
        <div><dt>Due date</dt><dd>{dueDay(row.dueDate)}</dd></div>
        <div><dt>Service period</dt><dd>{row.serviceFrom && row.serviceTo ? <>{dueDay(row.serviceFrom)} to {dueDay(row.serviceTo)}</> : "—"}</dd></div>
        <div><dt>Posted at (Manila)</dt><dd>{row.postedAt ? <time dateTime={row.postedAt}>{timestamp.format(new Date(row.postedAt))}</time> : "—"}</dd></div>
        <div><dt>Original amount</dt><dd>{peso(row.amount)}</dd></div>
        <div><dt>Net billed</dt><dd>{peso(row.netBilled)}</dd></div>
        <div><dt>Net paid</dt><dd>{peso(row.netPaid)}</dd></div>
        <div><dt>Outstanding</dt><dd>{peso(row.outstanding)}</dd></div>
      </dl>
      {!detail.updating && <div className="receivable-actions">
        {canEdit && <a className={buttonClass({ variant: "secondary" })} href={root + "/" + row.id + "/edit" + location.search}>Edit draft</a>}
        {canPost && <Button onClick={openAction({ kind: "post" })}>Post receivable</Button>}
        {canEdit && <Button variant="secondary" onClick={openAction({ kind: "discard" })}>Discard draft</Button>}
        {canPay && <Button onClick={openAction({ kind: "payment" })}>Record payment</Button>}
        {canCorrect && <Button variant="secondary" onClick={openAction({ kind: "adjust" })}>Adjust receivable</Button>}
        {canCorrect && row.netPaid === "0.00" && <Button variant="secondary" onClick={openAction({ kind: "void" })}>Void receivable</Button>}
      </div>}
    </section>
    {row.state !== "Draft" && row.state !== "Discarded" && <section className="partner-roster">
      <h2>Payments</h2>
      {row.payments.length ? <div className="card"><table className="responsive-records">
        <thead><tr>{["Date received", "Reference", "Amount", "Status"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{row.payments.map(payment => <tr key={payment.id}>
          <td data-label="Date received">{dueDay(payment.receivedOn)}</td><td data-label="Reference">{payment.reference ?? "—"}</td>
          <td data-label="Amount">{peso(payment.amount)}</td><td data-label="Status"><div className="receivable-actions">
            {payment.reversed ? "Reversed" : "Recorded"}
            {canCorrect && !payment.reversed && !detail.updating && <Button variant="secondary" onClick={openAction({ kind: "reverse", paymentId: payment.id })}>Reverse payment</Button>}
          </div></td>
        </tr>)}</tbody>
      </table></div> : <p className="muted">No payments recorded.</p>}
    </section>}
    <section className="partner-roster"><h2>Activity</h2><div className="card"><table className="responsive-records">
      <thead><tr>{["Action", "Staff member", "Time (Manila)", "Amount", "Reason"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{row.activity.map(event => <tr key={event.id}>
        <td data-label="Action">{activityLabels[event.kind]}</td><td data-label="Staff member">{event.actor}</td>
        <td data-label="Time (Manila)"><time dateTime={event.at}>{timestamp.format(new Date(event.at))}</time></td>
        <td data-label="Amount">{event.amount ? peso(event.amount) : "—"}</td><td data-label="Reason">{event.reason ?? "—"}</td>
      </tr>)}</tbody>
    </table></div></section>
    {action && <ActionDialog row={row} action={action} close={() => setAction(undefined)} refresh={detail.retry} />}
  </>;
}

export function PartnerReceivables({ id, user }: { id: string; user: SessionUser }) {
  const allowed = canViewReceivables(user);
  const summary = useList<PartnerReceivableSummary>(allowed ? `/partners/${id}/receivables/summary` : null);
  if (!allowed) return null;
  const query = "?partnerId=" + encodeURIComponent(id);
  return <section className="card form receivable-summary">
    <h2>Receivables</h2>
    {summary.updating && <p role="status" className="muted">Loading balances…</p>}
    {summary.error && <p className="error" role="alert">{summary.error} <Button type="button" variant="secondary" onClick={summary.retry}>Retry</Button></p>}
    {summary.value && <dl className="grid partner-contacts">
      <div><dt>Total outstanding</dt><dd><a className="person" href={root + query + "&status=open"}>{peso(summary.value.outstanding)}</a></dd></div>
      <div><dt>Past due</dt><dd><a className="person" href={root + query + "&status=open&dueWindow=before_today"}>{peso(summary.value.overdue)}</a></dd></div>
    </dl>}
    <div className="receivable-actions">
      <a className={buttonClass({ variant: "secondary" })} href={root + query}>View receivables</a>
      {user.grants.includes("receivable.create") && <a className={buttonClass()} href={root + "/new" + query}>Create draft</a>}
    </div>
  </section>;
}

export function Receivables({ path, user }: { path: string; user: SessionUser }) {
  const [, , id, action] = path.replace(/\/$/, "").split("/");
  if (id === "new") return <DraftForm />;
  if (id) return <Details id={id} user={user} editing={action === "edit"} />;
  return <Register user={user} />;
}
