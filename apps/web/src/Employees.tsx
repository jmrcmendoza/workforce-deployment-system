import { useContext, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  ClipboardList,
  Pencil,
  Plus,
  Search,
  UsersRound,
} from "lucide-react";
import {
  statuses,
  type Assignment,
  type Employee,
  type EmployeeStatus,
  type SessionUser,
} from "@wdms/shared";
import { api, message, useResource } from "./api";
import { Button, buttonClass } from "./components/ui/Button";
import { EmployeeDraftContext } from "./employeeDraft";

const root = "/employees";
const profile = (id: string) => root + "/" + id;
const back = (
  <a className="back" href={root}>
    <ArrowLeft size={16} /> Employee register
  </a>
);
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
function Register({ user }: { user: SessionUser }) {
  const initial = new URLSearchParams(location.search);
  const [query, setQuery] = useState(initial.get("q") ?? "");
  const [status, setStatus] = useState(initial.get("status") ?? "");
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (status) params.set("status", status);
  const result = useResource<Employee[]>(root + "?" + params);
  function filter(q: string, selection: string) {
    setQuery(q);
    setStatus(selection);
    const address = new URL(location.href);
    for (const [key, value] of [
      ["q", q],
      ["status", selection],
    ]) {
      if (value) address.searchParams.set(key, value);
      else address.searchParams.delete(key);
    }
    history.replaceState(null, "", address);
  }
  return (
    <>
      <div className="heading">
        <div className="title-row">
          <h1>Employee register</h1>
          {user.grants.includes("employee.create") && (
            <a className={buttonClass()} href={root + "/new"}>
              <Plus size={17} /> Add employee
            </a>
          )}
        </div>
      </div>
      <section className="card">
        <div className="toolbar">
          <div className="search">
            <Search size={17} />
            <input
              aria-label="Search by name or identifier"
              type="search"
              placeholder="Search by name or identifier"
              maxLength={200}
              value={query}
              onChange={(e) => filter(e.target.value, status)}
            />
          </div>
          <select
            aria-label="Filter by employment status"
            value={status}
            onChange={(e) => filter(query, e.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {result.error ? (
          <Notice text={result.error} />
        ) : !result.value ? (
          <p role="status" className="state">
            Loading employees…
          </p>
        ) : !result.value.length ? (
          <div className="state">
            <UsersRound />
            <h2>
              {query || status ? "No matching employees" : "No employees yet"}
            </h2>
            {(query || status) && (
              <Button variant="secondary" onClick={() => filter("", "")}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Identifier</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th aria-label="Profile" />
                  </tr>
                </thead>
                <tbody>
                  {result.value.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <a className="person" href={profile(row.id)}>
                          {row.name}
                        </a>
                      </td>
                      <td className="code">{row.identifier}</td>
                      <td>{row.email ?? "—"}</td>
                      <td>
                        <Badge status={row.status} />
                      </td>
                      <td>
                        <a
                          className="open"
                          aria-label={"Open " + row.name}
                          href={profile(row.id)}
                        >
                          <ChevronRight size={17} />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer>
              {result.value.length}{" "}
              {result.value.length === 1 ? "employee" : "employees"}
            </footer>
          </>
        )}
      </section>
    </>
  );
}

function EmployeeForm({ row, user }: { row?: Employee; user: SessionUser }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Employee>();
  const { draft, remember } = useContext(EmployeeDraftContext)!;
  const action = row ? "edit" : "create";
  const restored = draft?.action === action && draft.employeeId === row?.id ? draft.fields : undefined;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
        location.assign(profile(row.id));
        return;
      }
    }
    remember({ accountId: user.accountId, employeeId: row?.id, action, fields });
    setSaving(true);
    setError("");
    try {
      const saved = await api<Employee>(
        row ? profile(row.id) : root,
        row ? "PATCH" : "POST",
        fields,
      );
      remember(undefined);
      if (user.grants.includes("employee.view"))
        location.assign(profile(saved.id));
      else setCreated(saved);
    } catch (e) {
      setError(message(e));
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
        <a className={buttonClass()} href={root + "/new"}>
          Add employee
        </a>
      </section>
    );
  return (
    <>
      {user.grants.includes("employee.view") && back}
      <h1>{row ? "Edit employee" : "Add employee"}</h1>
      <form className="card form" onSubmit={submit}>
        <h2>Employee details</h2>
        <div className="grid">
          <label>
            Employee identifier
            <input
              name="identifier"
              defaultValue={restored?.identifier ?? row?.identifier}
              required
              maxLength={64}
            />
          </label>
          <label>
            Full name
            <input
              name="name"
              defaultValue={restored?.name ?? row?.name}
              required
              maxLength={200}
            />
          </label>
          <label>
            Email <small>Optional</small>
            <input
              name="email"
              type="email"
              defaultValue={restored?.email ?? row?.email ?? ""}
              maxLength={254}
            />
          </label>
          <label>
            Phone <small>Optional</small>
            <input
              name="phone"
              type="tel"
              defaultValue={restored?.phone ?? row?.phone ?? ""}
              maxLength={40}
            />
          </label>
          {!row && user.grants.includes("employee.manage") && (
            <label>
              Employment status
              <select name="status" defaultValue={restored?.status ?? "Active"}>
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {error && <Notice text={error} />}
        <div className="actions">
          <Button disabled={saving}>
            {saving ? "Saving…" : "Save employee"}
          </Button>
          <a
            className={buttonClass({ variant: "secondary" })}
            href={row ? profile(row.id) : root}
          >
            Cancel
          </a>
        </div>
      </form>
    </>
  );
}
function History({ id }: { id: string }) {
  const { value, error } = useResource<Assignment[]>(
    profile(id) + "/deployments",
  );
  if (error) return <Notice text={error} />;
  if (!value)
    return (
      <p className="state" role="status">
        Loading assignments…
      </p>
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
      <table>
        <thead>
          <tr>
            <th>Business partner</th>
            <th>Start date</th>
            <th>Planned end</th>
            <th>Final occupied day</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {value.map((row) => (
            <tr key={row.id}>
              <td>{row.partner}</td>
              <td>{row.start}</td>
              <td>{row.end}</td>
              <td>{row.completedOn ?? "—"}</td>
              <td>
                <Badge status={row.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Details({ row, user }: { row: Employee; user: SessionUser }) {
  const [employee, setEmployee] = useState(row);
  const [tab, setTab] = useState<"details" | "history">("details");
  const { draft, remember } = useContext(EmployeeDraftContext)!;
  const selection = draft?.action === "status" && draft.employeeId === row.id ? draft.fields.status : undefined;
  const [status, setStatus] = useState<EmployeeStatus>(
    selection === "Active" || selection === "Inactive" ? selection : row.status,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function changeStatus(event: FormEvent) {
    event.preventDefault();
    remember({ accountId: user.accountId, employeeId: row.id, action: "status", fields: { status } });
    setSaving(true);
    setError("");
    try {
      setEmployee(
        await api<Employee>(profile(row.id) + "/status", "PATCH", { status }),
      );
      remember(undefined);
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      {back}
      <div className="title-row">
        <div>
          <h1>{employee.name}</h1>
          <div className="subtitle">
            <span className="code">{employee.identifier}</span>
            <Badge status={employee.status} />
          </div>
        </div>
        {user.grants.includes("employee.edit") && (
          <a
            className={buttonClass({ variant: "secondary" })}
            href={profile(row.id) + "/edit"}
          >
            <Pencil size={15} /> Edit employee
          </a>
        )}
      </div>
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
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as EmployeeStatus)
                    }
                  >
                    {statuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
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
}: {
  id: string;
  edit: boolean;
  user: SessionUser;
}) {
  const { value, error } = useResource<Employee>(profile(id));
  if (error)
    return (
      <>
        {back}
        <Notice text={error} />
      </>
    );
  if (!value)
    return (
      <p role="status" className="state">
        Loading employee…
      </p>
    );
  return edit ? (
    <EmployeeForm row={value} user={user} />
  ) : (
    <Details row={value} user={user} />
  );
}
export function Employees({ user }: { user: SessionUser }) {
  const path = location.pathname.replace(/\/$/, "") || root;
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
        {user.grants.includes("employee.view") && back}
      </>
    );
  }
  if (create) return <EmployeeForm user={user} />;
  if (path === root) return <Register user={user} />;
  if (record)
    return <RecordPage user={user} id={record[1]} edit={Boolean(record[2])} />;
  return (
    <>
      <h1>Page not found</h1>
      <a className="back" href={root}>
        Employee register <ArrowUpRight size={15} />
      </a>
    </>
  );
}
