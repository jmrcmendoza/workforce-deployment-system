import { useContext, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ClipboardList,
  Pencil,
  Plus,
} from "lucide-react";
import {
  statuses,
  type Assignment,
  type Employee,
  type EmployeeStatus,
  type SessionUser,
} from "@wdms/shared";
import { api, ApiError, writeMessage, useResource } from "./api";
import { Button, buttonClass } from "./components/ui/Button";
import { EmployeeDraftContext, type EmployeeDraft } from "./employeeDraft";
import { Dialog } from "./components/ui/Dialog";
import { Select } from "./components/ui/Select";
import { RegisterFilters, useRegister } from "./components/ui/RegisterFilters";
import { LoadingSkeleton, RecordSkeleton, TableSkeleton } from "./components/ui/Skeleton";
import { listAddress, rememberList } from "./listReturn";
import { registerRules } from "./listFilters";
import { formatDay } from "./officeDates";
import { navigateWorkspace } from "./workspaceNavigation";

const root = "/employees";
const registerColumns = ["Employee", "Identifier", "Email", "Status"];
const historyColumns = ["Business partner", "Start date", "Planned end", "Final occupied day", "Status"];
const profile = (id: string) => root + "/" + id;
const registerAddress = () => listAddress(root, location.search, registerRules);
const registerSuffix = () => registerAddress().slice(root.length);
function RegisterBack() {
  return <a className="back" href={registerAddress()}><ArrowLeft size={16} aria-hidden="true" /> Back to employees</a>;
}
function Badge({ status }: { status: string }) {
  return <span className={"badge " + status.toLowerCase()}>{status}</span>;
}
function Notice({ text }: { text: string }) {
  return (
    <p role="alert" className="error">
      {text}
    </p>
  );
}
function Register({ user, restoreEditor }: { user: SessionUser; restoreEditor: boolean }) {
  const { draft, remember } = useContext(EmployeeDraftContext)!;
  const [editing, setEditing] = useState(restoreEditor && draft?.action === "create");
  const [receipt, setReceipt] = useState<Employee>();
  const [revision, setRevision] = useState(0);
  const { filters, list, address, suffix } = useRegister<Employee>(root, user, revision);
  return <>
    <div className="title-row">
      <h1 tabIndex={-1} data-results-heading>Employee register</h1>
      {user.grants.includes("employee.create") && <Button onClick={event => { event.currentTarget.focus(); setEditing(true); }}><Plus size={17} aria-hidden="true" /> Add employee</Button>}
    </div>
    {receipt && <p className="receipt" role="status">Employee registered. <a className="person" href={profile(receipt.id) + suffix}>View employee</a></p>}
    <RegisterFilters filters={filters} list={list} label="employee" searchLabel="Search name or identifier" />
    {list.updating && list.value === undefined && <div className="card"><TableSkeleton columns={registerColumns} /></div>}
    {!!list.value?.length && <div className="card"><table className="responsive-records">
      <thead><tr>{registerColumns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{list.value.map(row => <tr key={row.id}>
        <td data-label="Employee"><a className="person" data-record-id={row.id} href={profile(row.id) + suffix}
          onClick={() => rememberList(user.accountId, root, address, row.id)}>{row.name}</a></td>
        <td data-label="Identifier" className="code">{row.identifier}</td><td data-label="Email">{row.email ?? "—"}</td>
        <td data-label="Status"><Badge status={row.status} /></td>
      </tr>)}</tbody>
    </table></div>}
    {editing && <EmployeeForm user={user} onClose={() => { setEditing(false); remember(undefined); }} onSave={saved => {
      setEditing(false); setReceipt(saved); setRevision(value => value + 1);
    }} />}
  </>;
}

function EmployeeForm({ row, user, onClose, onSave }: {
  row?: Employee; user: SessionUser; onClose?: () => void; onSave?: (employee: Employee) => void;
}) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Employee>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const submitting = useRef(false);
  const { draft, remember } = useContext(EmployeeDraftContext)!;
  const action = row ? "edit" : "create";
  const restored = draft?.action === action && draft.employeeId === row?.id ? draft.fields : undefined;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const fields: Record<string, string> = {};
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string") fields[key] = value;
    }
    if (!row) fields.status ??= "Active";
    else {
      for (const key of ["identifier", "name", "email", "phone"] as const) {
        if (fields[key] === (row[key] ?? "")) delete fields[key];
      }
      if (!Object.keys(fields).length) {
        if (onClose) onClose();
        else navigateWorkspace(profile(row.id) + registerSuffix());
        return;
      }
    }
    const draft: EmployeeDraft = { accountId: user.accountId, employeeId: row?.id, action, fields };
    remember(draft);
    submitting.current = true;
    setSaving(true);
    setError("");
    setFieldErrors({});
    try {
      const saved = await api<Employee>(
        row ? profile(row.id) : root,
        row ? "PATCH" : "POST",
        fields,
      );
      remember(previous => previous === draft ? undefined : previous);
      if (!form.isConnected) return;
      if (onSave) onSave(saved);
      else if (user.grants.includes("employee.view")) navigateWorkspace(profile(saved.id) + registerSuffix());
      else setCreated(saved);
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors && Object.keys(e.fieldErrors).length) {
        setFieldErrors(e.fieldErrors);
        const invalid = form.elements.namedItem(Object.keys(e.fieldErrors)[0]);
        if (invalid instanceof HTMLElement) requestAnimationFrame(() => invalid.focus());
      } else setError(writeMessage(e));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  if (created)
    return (
      <section className="card form">
        <h1>Employee registered</h1>
        <p>
          {created.name} · {created.identifier}
        </p>
        <Button onClick={() => setCreated(undefined)}>Add employee</Button>
      </section>
    );
  const title = row ? "Edit employee" : "Add employee";
  const inputError = (name: string) => ({ "aria-invalid": Boolean(fieldErrors[name]), "aria-describedby": fieldErrors[name] ? "employee-error-" + name : undefined });
  const problem = (name: string) => fieldErrors[name] && <p id={"employee-error-" + name} className="field-error" role="alert">{fieldErrors[name]}</p>;
  const form = (cancel?: () => void) => <form className={cancel ? "dialog-form" : "card form"} onSubmit={submit}>
    <div className={cancel ? "dialog-body stack" : "stack"}>
      <div className="grid">
        <div><label>Employee identifier<input name="identifier" defaultValue={restored?.identifier ?? row?.identifier} required maxLength={64} {...inputError("identifier")} /></label>{problem("identifier")}</div>
        <div><label>Full name<input name="name" defaultValue={restored?.name ?? row?.name} required maxLength={200} {...inputError("name")} /></label>{problem("name")}</div>
        <div><label>Email <small>(optional)</small><input name="email" type="email" defaultValue={restored?.email ?? row?.email ?? ""} maxLength={254} {...inputError("email")} /></label>{problem("email")}</div>
        <div><label>Phone <small>(optional)</small><input name="phone" type="tel" defaultValue={restored?.phone ?? row?.phone ?? ""} maxLength={40} {...inputError("phone")} /></label>{problem("phone")}</div>
        {!row && (user.grants.includes("employee.manage") ? <label>Employment status
          <Select name="status" defaultValue={restored?.status ?? "Active"}>{statuses.map(status => <option key={status}>{status}</option>)}</Select>
        </label> : <p className="muted">Initial status · Active</p>)}
      </div>
      {error && <Notice text={error} />}
    </div>
    <div className={cancel ? "dialog-actions" : "actions"}>
      {cancel ? <Button type="button" variant="secondary" disabled={saving} onClick={cancel}>Cancel</Button> :
        user.grants.includes("employee.view") && <a className={buttonClass({ variant: "secondary" })} href={row ? profile(row.id) + registerSuffix() : registerAddress()}>Cancel</a>}
      <Button disabled={saving}>{saving ? "Saving…" : row ? "Save changes" : "Add employee"}</Button>
    </div>
  </form>;
  return onClose ? <Dialog title={title} pending={saving} onClose={onClose}>{form}</Dialog> : <>
    {user.grants.includes("employee.view") && <RegisterBack />}
    <h1>{title}</h1>{form()}
  </>;
}
function History({ id }: { id: string }) {
  const { value, error } = useResource<Assignment[]>(
    profile(id) + "/deployments",
  );
  if (error) return <Notice text={error} />;
  if (!value)
    return (
      <LoadingSkeleton label="Loading assignments…"><div className="scroll"><TableSkeleton columns={historyColumns} /></div></LoadingSkeleton>
    );
  if (!value.length)
    return (
      <div className="state">
        <ClipboardList />
        <h2>No assignments yet</h2>
      </div>
    );
  return (
    <div className="scroll">
      <table className="responsive-records">
        <thead>
          <tr>
            {historyColumns.map(column => <th key={column} scope="col">{column}</th>)}
          </tr>
        </thead>
        <tbody>
          {value.map((row) => (
            <tr key={row.id}>
              <td data-label="Business partner">{row.partner}</td>
              <td data-label="Start date"><time dateTime={row.start}>{formatDay(row.start)}</time></td>
              <td data-label="Planned end"><time dateTime={row.end}>{formatDay(row.end)}</time></td>
              <td data-label="Final occupied day">{row.completedOn ? <time dateTime={row.completedOn}>{formatDay(row.completedOn)}</time> : "—"}</td>
              <td data-label="Status">
                <Badge status={row.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Details({ row, user, restoreEditor }: { row: Employee; user: SessionUser; restoreEditor: boolean }) {
  const [employee, setEmployee] = useState(row);
  const [tab, setTab] = useState<"details" | "history">("details");
  const { draft, remember } = useContext(EmployeeDraftContext)!;
  const [editing, setEditing] = useState(restoreEditor && draft?.action === "edit" && draft.employeeId === row.id);
  const [receipt, setReceipt] = useState("");
  const statusSubmitting = useRef(false);
  const selection = draft?.action === "status" && draft.employeeId === row.id ? draft.fields.status : undefined;
  const [status, setStatus] = useState<EmployeeStatus>(
    selection === "Active" || selection === "Inactive" ? selection : row.status,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function changeStatus(event: FormEvent) {
    event.preventDefault();
    if (statusSubmitting.current) return;
    statusSubmitting.current = true;
    const draft: EmployeeDraft = { accountId: user.accountId, employeeId: row.id, action: "status", fields: { status } };
    remember(draft);
    setSaving(true);
    setError("");
    try {
      setEmployee(
        await api<Employee>(profile(row.id) + "/status", "PATCH", { status }),
      );
      remember(previous => previous === draft ? undefined : previous);
    } catch (e) {
      setError(writeMessage(e));
    } finally {
      statusSubmitting.current = false;
      setSaving(false);
    }
  }
  return (
    <>
      <RegisterBack />
      <div className="title-row">
        <div>
          <h1 tabIndex={-1}>{employee.name}</h1>
          <div className="subtitle">
            <span className="code">{employee.identifier}</span>
            <Badge status={employee.status} />
          </div>
        </div>
        {user.grants.includes("employee.edit") && (
          <Button variant="secondary" onClick={event => { event.currentTarget.focus(); setReceipt(""); setEditing(true); }}>
            <Pencil size={15} aria-hidden="true" /> Edit employee
          </Button>
        )}
      </div>
      {receipt && <p className="receipt" role="status">{receipt}</p>}
      {editing && <EmployeeForm row={employee} user={user} onClose={() => { setEditing(false); remember(undefined); }} onSave={saved => {
        setEmployee(saved); setStatus(saved.status); setEditing(false); setReceipt("Employee updated.");
      }} />}
      <section className="card">
        <div className="tabs">
          <button
            aria-pressed={tab === "details"}
            onClick={() => setTab("details")}
          >
            Employee details
          </button>
          {user.grants.includes("deployment.view") && user.grants.includes("partner.view") && (
            <button
              aria-pressed={tab === "history"}
              onClick={() => setTab("history")}
            >
              Assignment history
            </button>
          )}
        </div>
        {tab === "history" ? (
          <History id={row.id} />
        ) : (
          <div className="form">
            <dl className="grid">
              <div>
                <dt>Employee identifier</dt>
                <dd className="code">{employee.identifier}</dd>
              </div>
              <div>
                <dt>Full name</dt>
                <dd>{employee.name}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{employee.email ?? "—"}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{employee.phone ?? "—"}</dd>
              </div>
            </dl>
            {user.grants.includes("employee.manage") && (
              <form className="status-form" onSubmit={changeStatus}>
                <label>
                  Employment status
                  <Select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as EmployeeStatus)
                    }
                  >
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                </label>
                <Button disabled={saving || status === employee.status}>
                  {saving ? "Saving…" : "Save status"}
                </Button>
              </form>
            )}
            {error && <Notice text={error} />}
          </div>
        )}
      </section>
    </>
  );
}
function RecordPage({
  id,
  edit,
  user,
  restoreEditor,
}: {
  id: string;
  edit: boolean;
  user: SessionUser;
  restoreEditor: boolean;
}) {
  const { value, error } = useResource<Employee>(profile(id));
  if (error)
    return (
      <>
        <RegisterBack />
        <Notice text={error} />
      </>
    );
  if (!value)
    return <><RegisterBack /><RecordSkeleton label="Loading employee…" fields={4} editing={edit} /></>;
  return edit ? (
    <EmployeeForm row={value} user={user} />
  ) : (
    <Details row={value} user={user} restoreEditor={restoreEditor} />
  );
}
export function Employees({ user, path: route, restoreEditor }: { user: SessionUser; path: string; restoreEditor: boolean }) {
  const path = route.replace(/\/$/, "") || root;
  const record = /^\/employees\/([\da-f-]+)(\/edit)?$/i.exec(path);
  const create =
    path === root + "/new" ||
    (path === root &&
      !user.grants.includes("employee.view") &&
      user.grants.includes("employee.create"));
  if (
    (create && !user.grants.includes("employee.create")) ||
    (!create && !user.grants.includes("employee.view")) ||
    (record?.[2] && !user.grants.includes("employee.edit"))
  ) {
    return (
      <>
        <h1>Access denied</h1>
        <Notice text="Your account does not have access to this page." />
        {user.grants.includes("employee.view") && <RegisterBack />}
      </>
    );
  }
  if (create) return <EmployeeForm user={user} />;
  if (path === root) return <Register user={user} restoreEditor={restoreEditor} />;
  if (record)
    return <RecordPage user={user} id={record[1]} edit={Boolean(record[2])} restoreEditor={restoreEditor} />;
  return (
    <>
      <h1>Page not found</h1>
      <a className="back" href={root}>
        Employee register <ArrowUpRight size={15} />
      </a>
    </>
  );
}
