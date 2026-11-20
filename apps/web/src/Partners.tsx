import type { Deployment } from "@wdms/shared";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Pencil, Plus, Search } from "lucide-react";
import {
  statuses,
  type Partner,
  type PartnerPlacement,
  type SessionUser,
} from "@wdms/shared";
import { api, message, useResource } from "./api";
import { Button, buttonClass } from "./components/ui/Button";

const root = "/partners";
const profile = (id: string) => `${root}/${id}`;
const back = (
  <a className="back" href={root}>
    <ArrowLeft size={16} /> Business partners
  </a>
);

function Notice({ text }: { text: string }) {
  return (
    <p className="error" role="alert">
      {text}
    </p>
  );
}

function Badge({ status }: { status: Partner["status"] }) {
  return <span className={`badge ${status.toLowerCase()}`}>{status}</span>;
}

function Directory({ user }: { user: SessionUser }) {
  const [filters, setFilters] = useState(() => {
    const params = new URLSearchParams(location.search);
    return { q: params.get("q") ?? "", status: params.get("status") ?? "" };
  });
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  const { value, error } = useResource<Partner[]>(`${root}?${params}`);

  function filter(q: string, status: string) {
    setFilters({ q, status });
    const address = new URL(location.href);
    if (q) address.searchParams.set("q", q);
    else address.searchParams.delete("q");
    if (status) address.searchParams.set("status", status);
    else address.searchParams.delete("status");
    history.replaceState(null, "", address);
  }

  return (
    <>
      <div className="title-row">
        <h1>Business partners</h1>
        {user.grants.includes("partner.create") && (
          <a className={buttonClass()} href={root + "/new"}>
            <Plus size={17} /> Add partner
          </a>
        )}
      </div>
      <section className="card">
        <div className="toolbar">
          <div className="search">
            <Search size={17} />
            <input
              type="search"
              aria-label="Search partners by name"
              placeholder="Search by name"
              value={filters.q}
              maxLength={200}
              onChange={(e) => filter(e.target.value, filters.status)}
            />
          </div>
          <select
            aria-label="Filter by partner status"
            value={filters.status}
            onChange={(e) => filter(filters.q, e.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </div>
        {error ? (
          <Notice text={error} />
        ) : !value ? (
          <p className="state" role="status">
            Loading partners…
          </p>
        ) : value.length === 0 ? (
          <div className="state">
            <p>
              {filters.q || filters.status
                ? "No partners match these filters."
                : "No partners yet."}
            </p>
            {(filters.q || filters.status) && (
              <Button variant="secondary" onClick={() => filter("", "")}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Partner</th>
                  <th>Contact person</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {value.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <a className="person" href={profile(row.id)}>
                        {row.name}
                      </a>
                    </td>
                    <td>{row.contactName ?? "—"}</td>
                    <td>
                      <Badge status={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function PartnerForm({ row, user }: { row?: Partner; user: SessionUser }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Partner>();
  const canView = user.grants.includes("partner.view");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (row) {
      for (const key of ["name", "contactName", "phone", "email"] as const) {
        if (fields[key] === (row[key] ?? "")) delete fields[key];
      }
      if (Object.keys(fields).length === 0) {
        location.assign(profile(row.id));
        return;
      }
    }
    setSaving(true);
    setError("");
    try {
      const saved = await api<Partner>(
        row ? profile(row.id) : root,
        row ? "PATCH" : "POST",
        fields,
      );
      if (canView) location.assign(profile(saved.id));
      else setCreated(saved);
    } catch (e) {
      setError(message(e));
      setSaving(false);
    }
  }

  if (created)
    return (
      <section className="card form">
        <h1>Partner added</h1>
        <p>{created.name}</p>
        <a className={buttonClass()} href={root + "/new"}>
          Add another partner
        </a>
      </section>
    );
  return (
    <>
      {canView && back}
      <h1>{row ? "Edit partner" : "Add partner"}</h1>
      <form className="card form" onSubmit={save}>
        <div className="grid">
          <label>
            Partner name
            <input
              name="name"
              required
              maxLength={200}
              defaultValue={row?.name}
            />
          </label>
          <label>
            Contact person <small>Optional</small>
            <input
              name="contactName"
              maxLength={200}
              defaultValue={row?.contactName ?? ""}
            />
          </label>
          <label>
            Phone <small>Optional</small>
            <input
              name="phone"
              type="tel"
              maxLength={40}
              defaultValue={row?.phone ?? ""}
            />
          </label>
          <label>
            Email <small>Optional</small>
            <input
              name="email"
              type="email"
              maxLength={254}
              defaultValue={row?.email ?? ""}
            />
          </label>
        </div>
        {error && <Notice text={error} />}
        <div className="actions">
          <Button disabled={saving}>
            {saving ? "Saving…" : "Save partner"}
          </Button>
          {canView && (
            <a
              className={buttonClass({ variant: "secondary" })}
              href={row ? profile(row.id) : root}
            >
              Cancel
            </a>
          )}
        </div>
      </form>
    </>
  );
}

function Roster({ id }: { id: string }) {
  const { value, error } = useResource<PartnerPlacement[]>(
    profile(id) + "/deployments?status=Active",
  );
  if (error) return <Notice text={error} />;
  if (!value)
    return (
      <p className="state" role="status">
        Loading current deployments…
      </p>
    );
  if (!value.length)
    return <p className="state">No employees are currently deployed here.</p>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Employee</th>
            <th>Identifier</th>
            <th>Start date</th>
            <th>Planned end</th>
          </tr>
        </thead>
        <tbody>
          {value.map((row) => (
            <tr key={row.id}>
              <td>
                <a className="person" href={`/employees/${row.employeeId}`}>
                  {row.name}
                </a>
              </td>
              <td className="code">{row.identifier}</td>
              <td>{row.start}</td>
              <td>{row.end}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DeploymentHistory({ id }: { id: string }) {
  const { value, error } = useResource<Deployment[]>(profile(id) + "/deployments");
  if (error) return <Notice text={error} />;
  if (!value) return <p role="status">Loading history…</p>;
  if (!value.length) return <p>No deployment history yet.</p>;
  return <div className="scroll"><table><thead><tr><th>Employee</th><th>Start</th><th>Planned end</th><th>Final day</th><th>Status</th></tr></thead><tbody>{value.map(row => <tr key={row.id}><td><a href={"/employees/" + row.employeeId}>{row.employee}</a></td><td>{row.start}</td><td>{row.end}</td><td>{row.completedOn ?? "—"}</td><td>{row.status}</td></tr>)}</tbody></table></div>;
}

function Details({ row, user }: { row: Partner; user: SessionUser }) {
  const [partner, setPartner] = useState(row);
  const [status, setStatus] = useState(row.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const canReadRoster =
    user.grants.includes("employee.view") &&
    user.grants.includes("deployment.view");
  async function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      setPartner(
        await api<Partner>(profile(row.id) + "/status", "PATCH", { status }),
      );
      setSaved(true);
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
          <h1>{partner.name}</h1>
          <div className="subtitle">
            <Badge status={partner.status} />
          </div>
        </div>
        {user.grants.includes("partner.edit") && (
          <a
            className={buttonClass({ variant: "secondary" })}
            href={profile(row.id) + "/edit"}
          >
            <Pencil size={16} /> Edit partner
          </a>
        )}
      </div>
      <section className="card form">
        <h2>Contact details</h2>
        <dl className="grid">
          <div>
            <dt>Contact person</dt>
            <dd>{partner.contactName ?? "—"}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>{partner.phone ?? "—"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{partner.email ?? "—"}</dd>
          </div>
        </dl>
        {user.grants.includes("partner.manage") && (
          <form className="status-form" onSubmit={saveStatus}>
            <label>
              Partner status
              <select
                value={status}
                disabled={saving}
                onChange={(e) => {
                  setStatus(
                    e.target.value === "Active" ? "Active" : "Inactive",
                  );
                  setSaved(false);
                  setError("");
                }}
              >
                {statuses.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <Button disabled={saving || status === partner.status}>
              {saving ? "Saving…" : "Update status"}
            </Button>
          </form>
        )}
        {error && <Notice text={error} />}
        {saved && (
          <p className="subtitle" role="status">
            Partner status updated.
          </p>
        )}
      </section>
      {canReadRoster && <section className="card"><h2>Deployment history</h2><DeploymentHistory id={row.id} /></section>}
      <section className="card partner-roster">
        <h2>Current deployments</h2>
        {canReadRoster ? (
          <Roster id={row.id} />
        ) : (
          <p className="state">
            Your account cannot view the deployment roster.
          </p>
        )}
      </section>
    </>
  );
}

function PartnerPage({
  id,
  edit,
  user,
}: {
  id: string;
  edit: boolean;
  user: SessionUser;
}) {
  const { value, error } = useResource<Partner>(profile(id));
  if (error)
    return (
      <>
        {back}
        <Notice text={error} />
      </>
    );
  if (!value)
    return (
      <p className="card state" role="status">
        Loading partner…
      </p>
    );
  return edit ? (
    <PartnerForm row={value} user={user} />
  ) : (
    <Details row={value} user={user} />
  );
}

export function Partners({ user, path }: { user: SessionUser; path: string }) {
  const [, , id, action, extra] = path.replace(/\/$/, "").split("/");
  if (extra !== undefined)
    return (
      <>
        {back}
        <Notice text="Page not found." />
      </>
    );
  if (id === "new" && !action) {
    return user.grants.includes("partner.create") ? (
      <PartnerForm user={user} />
    ) : (
      <Notice text="Your account cannot add partners." />
    );
  }
  if (!user.grants.includes("partner.view"))
    return <Notice text="Your account cannot view partners." />;
  if (!id) return <Directory user={user} />;
  if (action && action !== "edit")
    return (
      <>
        {back}
        <Notice text="Page not found." />
      </>
    );
  if (action === "edit" && !user.grants.includes("partner.edit"))
    return (
      <>
        {back}
        <Notice text="Your account cannot edit partners." />
      </>
    );
  return <PartnerPage id={id} edit={action === "edit"} user={user} />;
}
