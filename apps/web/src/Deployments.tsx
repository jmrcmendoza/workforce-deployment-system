import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { deploymentLinkGrants, deploymentStatuses, type Deployment, type Employee, type Partner, type SessionUser } from "@wdms/shared";
import { api, ApiError, useList, useResource, writeMessage } from "./api";
import { deploymentRules, filterParams, useFilters } from "./listFilters";
import { listAddress, rememberList, useListReturn } from "./listReturn";
import { formatDay, officeDay, parseDateInput, previousDay } from "./officeDates";
import { Button } from "./components/ui/Button";
import { Dialog } from "./components/ui/Dialog";
import { EmployeePicker } from "./components/ui/EmployeePicker";
import { FilterPanel } from "./components/ui/FilterPanel";
import { FilterChips, ListFeedback } from "./components/ui/ListFeedback";
import { RowActions } from "./components/ui/RowActions";
import { Select } from "./components/ui/Select";
import { DateField } from "./components/ui/DateField";
import { LoadingSkeleton, RecordSkeleton, Skeleton, TableSkeleton } from "./components/ui/Skeleton";

const root = "/deployments";
const deploymentColumns = ["Employee", "Business partner", "Start", "Planned end", "Final day", "Status"];
const links = (user: SessionUser) => deploymentLinkGrants.every(grant => user.grants.includes(grant));
const canRead = (user: SessionUser) => links(user) && user.grants.includes("deployment.view");
type Mutation = { kind: "book" } | { kind: "edit" | "complete"; row: Deployment };

function finalLimit(row: Deployment) {
  const yesterday = previousDay(officeDay());
  return row.end < yesterday ? row.end : yesterday;
}

function rowActions(row: Deployment, user: SessionUser, open: (mutation: Mutation) => void) {
  if (row.completedOn) return [];
  const actions = [];
  if (user.grants.includes("deployment.edit")) actions.push({ label: "Edit / extend", select: () => open({ kind: "edit", row }) });
  if (user.grants.includes("deployment.manage") && row.start <= finalLimit(row)) {
    actions.push({ label: "Complete deployment", select: () => open({ kind: "complete", row }) });
  }
  return actions;
}

function Day({ value }: { value: string | null }) {
  return value ? <time dateTime={value}>{formatDay(value)}</time> : <>—</>;
}

function Badge({ value }: { value: Deployment["status"] }) {
  return <span className={"badge " + value.toLowerCase()}>{value}</span>;
}

function PartnerSelect({ name, value, partners, onChange, required, errorId }: {
  name?: string; value: string; partners: Partner[]; onChange: (value: string) => void; required?: boolean;
  errorId?: string;
}) {
  return <Select name={name} aria-label="Business partner" aria-invalid={Boolean(errorId) || undefined} aria-describedby={errorId}
    value={value} required={required} onChange={e => onChange(e.target.value)}>
    <option value="">{required ? "Select a business partner" : "All business partners"}</option>
    {value && !partners.some(partner => partner.id === value) && <option value={value}>Selected partner unavailable</option>}
    {partners.map(partner => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
  </Select>;
}

function DeploymentFilters({ values, partners, onApply }: {
  values: Record<string, string>;
  partners: ReturnType<typeof useList<Partner[]>>;
  onApply: (values: Record<string, string>) => void;
}) {
  const [draft, setDraft] = useState(() => ({
    partnerId: values.partnerId ?? "",
    status: values.status ?? "",
    from: values.from ? formatDay(values.from) : "",
    to: values.to ? formatDay(values.to) : "",
  }));
  const [error, setError] = useState<{ field: "from" | "to"; text: string }>();
  function set(key: keyof typeof draft, value: string) {
    setDraft(previous => ({ ...previous, [key]: value }));
    setError(undefined);
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const from = parseDateInput(draft.from);
    const to = parseDateInput(draft.to);
    const field = draft.from.trim() && !from ? "from" : draft.to.trim() && !to ? "to" : undefined;
    if (field) {
      setError({ field, text: "Enter a valid date as DD MMM YYYY or YYYY-MM-DD." });
      event.currentTarget.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus();
      return;
    }
    if (from && to && from > to) {
      setError({ field: "to", text: "Through must be on or after From." });
      event.currentTarget.querySelector<HTMLInputElement>("[name=to]")?.focus();
      return;
    }
    onApply({ ...draft, from: from ?? "", to: to ?? "" });
  }
  return <form onSubmit={apply} className="filter-panel-form">
    <div className="filter-panel-body stack">
      <div>
        {partners.updating && !partners.value ? <>
          <p className="skeleton-field-label">Business partner</p>
          <LoadingSkeleton label="Loading business partners…"><Skeleton className="skeleton-control" /></LoadingSkeleton>
        </> : <label>Business partner<PartnerSelect name="partnerId" value={draft.partnerId} partners={partners.value ?? []} onChange={value => set("partnerId", value)} /></label>}
        {partners.error && <div className="list-feedback" role="alert">Business partner filter unavailable. <Button type="button" variant="secondary" onClick={partners.retry}>Retry</Button></div>}
      </div>
      <label>Status
        <Select name="status" value={draft.status} onChange={event => set("status", event.target.value)}>
          <option value="">All statuses</option>
          {deploymentStatuses.map(status => <option key={status}>{status}</option>)}
        </Select>
      </label>
      <fieldset className="stack"><legend>Placement overlaps</legend>
        <DateField name="from" label="From" value={draft.from} onChange={value => set("from", value)}
          errorId={error?.field === "from" ? "filter-range-error" : undefined} />
        <DateField name="to" label="Through" value={draft.to} onChange={value => set("to", value)}
          min={parseDateInput(draft.from)} errorId={error?.field === "to" ? "filter-range-error" : undefined} />
        {error && <p className="field-error" id="filter-range-error" role="alert">{error.text}</p>}
      </fieldset>
    </div>
    <div className="filter-panel-actions">
      <Button type="button" variant="secondary" onClick={() => { setDraft({ partnerId: "", status: "", from: "", to: "" }); setError(undefined); }}>Reset</Button>
      <Button type="submit">Apply filters</Button>
    </div>
  </form>;
}

function DeploymentForm({ mutation, onClose, onSave }: {
  mutation: Mutation; onClose: () => void; onSave: (row: Deployment) => void;
}) {
  const row = mutation.kind === "book" ? undefined : mutation.row;
  const complete = mutation.kind === "complete";
  const range = row && complete ? finalLimit(row) : undefined;
  const [employee, setEmployee] = useState<Employee>();
  const [partner, setPartner] = useState("");
  const [dates, setDates] = useState(() => ({
    start: row ? formatDay(row.start) : "",
    end: row ? formatDay(row.end) : "",
    completedOn: "",
  }));
  const partners = useList<Partner[]>(row ? null : "/partners?status=Active");
  const loadingPartners = partners.updating && !partners.value;
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  function changeDate(field: keyof typeof dates, value: string) {
    setDates(previous => ({ ...previous, [field]: value }));
    setFields(previous => previous[field] ? { ...previous, [field]: "" } : previous);
  }

  function focus(form: HTMLFormElement, field: string) {
    const input = field === "employeeId" ? form.querySelector("[role=combobox]") : form.elements.namedItem(field);
    if (input instanceof HTMLElement) input.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || loadingPartners) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setError("");
    setFields({});
    let validation: Record<string, string> = {};
    const dateError = "Enter a valid date as DD MMM YYYY or YYYY-MM-DD.";
    if (!row && !employee) validation = { employeeId: "Choose an active employee." };
    else if (complete && row && range) {
      const day = parseDateInput(dates.completedOn);
      if (!day) validation = { completedOn: dateError };
      else if (day < row.start || day > range) {
        validation = { completedOn: `Choose ${formatDay(row.start)} through ${formatDay(range)}.` };
      } else data.completedOn = day;
    } else {
      const start = parseDateInput(dates.start);
      const end = parseDateInput(dates.end);
      if (!start) validation = { start: dateError };
      else if (!end) validation = { end: dateError };
      else if (end < start) validation = { end: "Choose " + formatDay(start) + " or later." };
      else Object.assign(data, { start, end });
    }
    if (Object.keys(validation).length) {
      setFields(validation);
      focus(form, Object.keys(validation)[0]);
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      const saved = await api<Deployment>(
        row ? root + "/" + row.id + (complete ? "/complete" : "") : root,
        row && !complete ? "PATCH" : "POST",
        data,
      );
      onSave(saved);
    } catch (e) {
      if (e instanceof ApiError && e.code === "deployment_overlap") validation = { end: e.message };
      else if (e instanceof ApiError && e.status === 400 && complete) validation = { completedOn: e.fieldErrors?.completedOn ?? e.message };
      else if (e instanceof ApiError && e.fieldErrors && Object.keys(e.fieldErrors).length) validation = e.fieldErrors;
      if (Object.keys(validation).length) {
        setFields(validation);
        requestAnimationFrame(() => focus(form, Object.keys(validation)[0]));
      } else setError(writeMessage(e));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const title = complete ? "Complete deployment" : row ? "Edit deployment" : "Book deployment";
  const action = complete ? "Record completion" : row ? "Save changes" : title;
  const description = row ? row.employee + " · " + row.partner : "Select an active employee and business partner.";
  const invalid = (field: string) => ({ "aria-invalid": Boolean(fields[field]), "aria-describedby": fields[field] ? field + "-error" : undefined });
  const problem = (field: string) => fields[field] && <p id={field + "-error"} className="field-error" role="alert">{fields[field]}</p>;
  const dateDescription = (field: string) => fields[field] ? field + "-error" : undefined;

  return <Dialog title={title} description={description} pending={pending} onClose={onClose}>{cancel =>
    <form className="dialog-form" onSubmit={submit} onChange={event => {
      const name = event.target instanceof HTMLElement ? event.target.getAttribute("name") ?? "" : "";
      if (fields[name]) setFields(previous => ({ ...previous, [name]: "" }));
    }}>
      <div className="dialog-body stack">
        {!row && <>
          <div><EmployeePicker label="Employee" activeOnly value={employee} invalid={Boolean(fields.employeeId)}
            errorId={fields.employeeId ? "employeeId-error" : undefined}
            onSelect={choice => { setEmployee(choice); setFields(previous => ({ ...previous, employeeId: "" })); }} />
            {problem("employeeId")}
          </div>
          <div>{loadingPartners ? <>
            <p className="skeleton-field-label">Business partner</p>
            <LoadingSkeleton label="Loading business partners…"><Skeleton className="skeleton-control" /></LoadingSkeleton>
            <input type="hidden" name="partnerId" value={partner} />
          </> : <label>Business partner<PartnerSelect name="partnerId" value={partner} partners={partners.value ?? []} onChange={setPartner}
            required errorId={fields.partnerId ? "partnerId-error" : undefined} /></label>}
            {partners.error && <div role="alert"><p>{partners.error}</p><Button type="button" variant="secondary" onClick={partners.retry}>Retry</Button></div>}
            {problem("partnerId")}
          </div>
        </>}
        {complete && row && range ? <>
          <DateField name="completedOn" label="Final occupied day" value={dates.completedOn} onChange={value => changeDate("completedOn", value)}
            required min={row.start} max={range} errorId={dateDescription("completedOn")} />
          {problem("completedOn")}
          <p className="muted">Choose {formatDay(row.start)} through {formatDay(range)}. The planned end stays in the record.</p>
        </> : <>
          <div className="grid">
            <div><DateField name="start" label="Start date" value={dates.start} onChange={value => changeDate("start", value)}
              required errorId={dateDescription("start")} />{problem("start")}</div>
            <div><DateField name="end" label="Planned end" value={dates.end} onChange={value => changeDate("end", value)}
              required min={parseDateInput(dates.start)} errorId={dateDescription("end")} />{problem("end")}</div>
          </div>
          <label>Notes <small>(optional)</small><textarea name="notes" rows={3} maxLength={4000} defaultValue={row?.notes ?? ""} {...invalid("notes")} /></label>
          {problem("notes")}
          <p className="muted">Dates include the first and last occupied day.</p>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="dialog-actions"><Button type="button" variant="secondary" onClick={cancel} disabled={pending}>Cancel</Button><Button disabled={pending || loadingPartners}>{pending ? "Saving…" : action}</Button></div>
    </form>}
  </Dialog>;
}

function DeploymentList({ user }: { user: SessionUser }) {
  const filters = useFilters(deploymentRules);
  const values = filters.values;
  const params = filterParams(deploymentRules, values);
  const address = listAddress(root, params.toString(), deploymentRules);
  const read = canRead(user);
  const book = links(user) && user.grants.includes("deployment.create");
  const [revision, setRevision] = useState(0);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee>();
  const [mutation, setMutation] = useState<Mutation>();
  const [receipt, setReceipt] = useState<{ row: Deployment; text: string }>();
  const [filtersOpened, setFiltersOpened] = useState(false);
  const restoreAfterSave = useRef(false);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const results = useList<Deployment[]>(read ? address : null, revision);
  const partners = useList<Partner[]>(read && filtersOpened ? "/partners" : null);
  const employeeFromUrl = useList<Employee>(read && values.employeeId && selectedEmployee?.id !== values.employeeId ? "/employees/" + values.employeeId : null);
  const employeeName = selectedEmployee?.id === values.employeeId ? selectedEmployee?.name :
    !employeeFromUrl.updating ? employeeFromUrl.value?.name : undefined;
  const chosenPartner = partners.value?.find(partner => partner.id === values.partnerId);
  const partnerFromUrl = useList<Partner>(read && values.partnerId && !chosenPartner ? "/partners/" + values.partnerId : null);
  const partnerName = chosenPartner?.name ?? (partnerFromUrl.value?.id === values.partnerId ? partnerFromUrl.value?.name : undefined);
  const rows = results.value ?? [];
  useListReturn(user.accountId, root, address, !results.updating && !results.error && results.value !== undefined);
  useEffect(() => {
    if (results.updating || !restoreAfterSave.current) return;
    restoreAfterSave.current = false;
    if (document.activeElement === document.body) resultsHeading.current?.focus();
  }, [results.updating]);

  const chips = [
    values.status && { key: "status", label: "Status · " + values.status },
    values.employeeId && { key: "employeeId", label: "Employee · " + (employeeName ?? (employeeFromUrl.updating ? "Loading…" : "Unavailable")) },
    values.partnerId && { key: "partnerId", label: "Partner · " + (partnerName ?? (partnerFromUrl.updating ? "Loading…" : "Unavailable")) },
    values.from && { key: "from", label: "From · " + formatDay(values.from) },
    values.to && { key: "to", label: "Through · " + formatDay(values.to) },
  ].filter(chip => Boolean(chip)) as { key: string; label: string }[];
  const suffix = params.size ? "?" + params : "";
  const detail = (id: string) => root + "/" + id + suffix;
  const clear = () => filters.filter({});
  const showReceiptLink = read && receipt && (results.error || (!results.updating && !rows.some(row => row.id === receipt.row.id)));
  const hasRowActions = user.grants.includes("deployment.edit") || user.grants.includes("deployment.manage");

  function saved(row: Deployment) {
    const text = mutation?.kind === "book" ? "Deployment booked" : mutation?.kind === "complete" ? "Completion recorded" : "Deployment updated";
    restoreAfterSave.current = read && mutation?.kind !== "book";
    setMutation(undefined);
    setReceipt({ row, text });
    if (read) setRevision(value => value + 1);
  }

  function openBooking(event: MouseEvent<HTMLButtonElement>) {
    event.currentTarget.focus();
    setMutation({ kind: "book" });
  }

  function recordLink(row: Deployment) {
    return <a className="person" data-record-id={row.id} href={detail(row.id)}
      onClick={() => rememberList(user.accountId, root, address, row.id)}>{row.employee}</a>;
  }

  function actions(row: Deployment) {
    return <RowActions label={"Actions for " + row.employee + " at " + row.partner} actions={rowActions(row, user, setMutation)} />;
  }

  return <>
    <div className={read ? "title-row deployment-list-title" : "title-row"}>
      <h1 ref={resultsHeading} tabIndex={-1} data-results-heading>Employee deployments</h1>
      {book && <Button onClick={openBooking}><Plus size={17} aria-hidden="true" /> Book deployment</Button>}
    </div>
    {receipt && <div className="receipt" role="status">
      {receipt.text}.
      {showReceiptLink && <a className="person" href={detail(receipt.row.id)} onClick={() => rememberList(user.accountId, root, address, receipt.row.id)}>View deployment</a>}
    </div>}
    {read && <>
      <div className="toolbar list-toolbar deployment-toolbar">
        <EmployeePicker label="Employee search" onSelect={item => { if (item) { setSelectedEmployee(item); filters.select("employeeId", item.id); } }} />
        <FilterPanel count={chips.length - Number(Boolean(values.employeeId))} onOpen={() => setFiltersOpened(true)}>{close =>
          <DeploymentFilters values={values} partners={partners}
            onApply={draft => { filters.filter({ ...values, ...draft }); close(); }} />
        }</FilterPanel>
        {book && <div className="compact-book"><Button onClick={openBooking}><Plus size={17} aria-hidden="true" /> Book deployment</Button></div>}
      </div>
      {filters.invalid && <p className="list-feedback" role="status">Some filters could not be restored from this address.</p>}
      <FilterChips chips={chips} remove={filters.remove} clear={clear} />
      <ListFeedback updating={results.updating} error={results.error} count={results.value?.length}
        label="deployment" filtered={Boolean(chips.length)} retry={results.retry} clear={clear} />
      {results.updating && results.value === undefined && <TableSkeleton mobileCards
        columns={hasRowActions ? [...deploymentColumns, ""] : deploymentColumns} />}
      {rows.length > 0 && <>
        <div className="card deployment-table">
          <table>
            <thead><tr>
              {deploymentColumns.map(column => <th key={column} scope="col">{column}</th>)}
              {hasRowActions && <th scope="col"><span className="sr-only">Actions</span></th>}
            </tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
              <td>{recordLink(row)}</td><td>{row.partner}</td><td><Day value={row.start} /></td>
              <td><Day value={row.end} /></td><td><Day value={row.completedOn} /></td><td><Badge value={row.status} /></td>
              {hasRowActions && <td>{actions(row)}</td>}
            </tr>)}</tbody>
          </table>
        </div>
        <ul className="deployment-records">{rows.map(row => <li className="card deployment-record" key={row.id}>
          <div className="record-heading">{recordLink(row)}<Badge value={row.status} /></div>
          <p>{row.partner}</p>
          <div className="record-heading"><p>Planned end <Day value={row.end} /></p>{actions(row)}</div>
        </li>)}</ul>
        <p className="muted list-note">All dates in Manila time</p>
      </>}
    </>}
    {mutation && <DeploymentForm mutation={mutation} onSave={saved} onClose={() => setMutation(undefined)} />}
  </>;
}

function DeploymentDetail({ id, user }: { id: string; user: SessionUser }) {
  const result = useResource<Deployment>(root + "/" + id);
  const [mutation, setMutation] = useState<Mutation>();
  const [notice, setNotice] = useState("");
  const row = result.value;
  const back = listAddress(root, location.search, deploymentRules);

  return <>
    <a className="back" href={back}><ArrowLeft size={16} aria-hidden="true" /> Back to deployments</a>
    {result.error ? <div className="card state" role="alert">{result.error}</div> : !row ? <RecordSkeleton label="Loading deployment…" fields={7} /> : <>
      <div className="title-row"><h1 tabIndex={-1} data-results-heading>{row.employee} · {row.partner}</h1>
        <RowActions label="Deployment actions" actions={rowActions(row, user, setMutation)} /></div>
      {notice && <p className="receipt" role="status">{notice}</p>}
      <section className="card form">
        <dl className="grid">
          <div><dt>Employee</dt><dd><a className="person" href={"/employees/" + row.employeeId}>{row.employee}</a></dd></div>
          <div><dt>Business partner</dt><dd><a className="person" href={"/partners/" + row.partnerId}>{row.partner}</a></dd></div>
          <div><dt>Start date</dt><dd><Day value={row.start} /></dd></div>
          <div><dt>Planned end</dt><dd><Day value={row.end} /></dd></div>
          <div><dt>Final occupied day</dt><dd><Day value={row.completedOn} /></dd></div>
          <div><dt>Status</dt><dd><Badge value={row.status} /></dd></div>
          <div><dt>Notes</dt><dd className="record-notes">{row.notes || "—"}</dd></div>
        </dl>
      </section>
    </>}
    {mutation && <DeploymentForm mutation={mutation} onClose={() => setMutation(undefined)} onSave={saved => {
      result.setValue(saved);
      setNotice(mutation.kind === "complete" ? "Completion recorded." : "Deployment updated.");
      setMutation(undefined);
    }} />}
  </>;
}

export function Deployments({ user, path }: { user: SessionUser; path: string }) {
  const normalized = path.replace(/\/$/, "");
  if (normalized === root) return <DeploymentList user={user} />;
  const match = /^\/deployments\/([\da-f-]+)$/i.exec(normalized);
  if (!match) return <h1>Deployment page not found</h1>;
  if (!canRead(user)) return <h1>Access denied</h1>;
  return <DeploymentDetail id={match[1]} user={user} />;
}
