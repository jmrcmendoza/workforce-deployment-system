import type { Deployment } from "@wdms/shared";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import {
  statuses,
  type Partner,
  type PartnerPlacement,
  type SessionUser,
} from "@wdms/shared";
import { api, writeMessage, useResource } from "./api";
import { Button, buttonClass } from "./components/ui/Button";
import { Dialog } from "./components/ui/Dialog";
import { Select } from "./components/ui/Select";
import { RegisterFilters, useRegister } from "./components/ui/RegisterFilters";
import { LoadingSkeleton, RecordSkeleton, TableSkeleton } from "./components/ui/Skeleton";
import { listAddress, rememberList } from "./listReturn";
import { registerRules } from "./listFilters";
import { formatDay, officeDay } from "./officeDates";
import { navigateWorkspace } from "./workspaceNavigation";
import { PartnerReceivables } from "./Receivables";

const root = "/partners";
const directoryColumns = ["Partner", "Contact person", "Status"];
const rosterColumns = ["Employee", "Identifier", "Start date", "Planned end", "Status"];
const historyColumns = ["Employee", "Start", "Planned end", "Final day", "Status"];
const profile = (id: string) => `${root}/${id}`;
const registerAddress = () => listAddress(root, location.search, registerRules);
const registerSuffix = () => registerAddress().slice(root.length);
function RegisterBack() {
  return <a className="back" href={registerAddress()}><ArrowLeft size={16} aria-hidden="true" /> Back to business partners</a>;
}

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
  const [editing, setEditing] = useState(false);
  const [receipt, setReceipt] = useState<Partner>();
  const [revision, setRevision] = useState(0);
  const { filters, list, address, suffix } = useRegister<Partner>(root, user, revision);

  return <>
    <div className="title-row">
      <h1 tabIndex={-1} data-results-heading>Business partners</h1>
      {user.grants.includes("partner.create") && <Button onClick={event => { event.currentTarget.focus(); setEditing(true); }}><Plus size={17} aria-hidden="true" /> Add partner</Button>}
    </div>
    {receipt && <p className="receipt" role="status">Partner added. <a className="person" href={profile(receipt.id) + suffix}>View partner</a></p>}
    <RegisterFilters filters={filters} list={list} label="business partner" searchLabel="Search partners by name" />
    {list.updating && list.value === undefined && <div className="card"><TableSkeleton columns={directoryColumns} /></div>}
    {!!list.value?.length && <div className="card"><table className="responsive-records">
      <thead><tr>{directoryColumns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{list.value.map(row => <tr key={row.id}>
        <td data-label="Partner"><a className="person" data-record-id={row.id} href={profile(row.id) + suffix}
          onClick={() => rememberList(user.accountId, root, address, row.id)}>{row.name}</a></td>
        <td data-label="Contact person">{row.contactName ?? "—"}</td>
        <td data-label="Status"><Badge status={row.status} /></td>
      </tr>)}</tbody>
    </table></div>}
    {editing && <PartnerForm user={user} onClose={() => setEditing(false)} onSave={saved => {
      setEditing(false); setReceipt(saved); setRevision(value => value + 1);
    }} />}
  </>;
}

function PartnerForm({ row, user, onClose, onSave }: {
  row?: Partner; user: SessionUser; onClose?: () => void; onSave?: (partner: Partner) => void;
}) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Partner>();
  const submitting = useRef(false);
  const canView = user.grants.includes("partner.view");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    if (row) {
      for (const key of ["name", "contactName", "phone", "email"] as const) {
        if (fields[key] === (row[key] ?? "")) delete fields[key];
      }
      if (Object.keys(fields).length === 0) {
        if (onClose) onClose();
        else navigateWorkspace(profile(row.id) + registerSuffix());
        return;
      }
    }
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const saved = await api<Partner>(
        row ? profile(row.id) : root,
        row ? "PATCH" : "POST",
        fields,
      );
      if (!form.isConnected) return;
      if (onSave) onSave(saved);
      else if (canView) navigateWorkspace(profile(saved.id) + registerSuffix());
      else setCreated(saved);
    } catch (e) {
      setError(writeMessage(e));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  if (created)
    return (
      <section className="card form">
        <h1>Partner added</h1>
        <p>{created.name}</p>
        <Button onClick={() => setCreated(undefined)}>Add another partner</Button>
      </section>
    );
  const title = row ? "Edit partner" : "Add partner";
  const form = (cancel?: () => void) => <form className={cancel ? "dialog-form" : "card form"} onSubmit={save}>
    <div className={cancel ? "dialog-body stack" : "stack"}>
      <div className="grid">
        <label>Partner name<input name="name" required maxLength={200} defaultValue={row?.name} /></label>
        <label>Contact person <small>(optional)</small><input name="contactName" maxLength={200} defaultValue={row?.contactName ?? ""} /></label>
        <label>Email <small>(optional)</small><input name="email" type="email" maxLength={254} defaultValue={row?.email ?? ""} /></label>
        <label>Phone <small>(optional)</small><input name="phone" type="tel" maxLength={40} defaultValue={row?.phone ?? ""} /></label>
      </div>
      {error && <Notice text={error} />}
    </div>
    <div className={cancel ? "dialog-actions" : "actions"}>
      {cancel ? <Button type="button" variant="secondary" onClick={cancel} disabled={saving}>Cancel</Button> :
        canView && <a className={buttonClass({ variant: "secondary" })} href={row ? profile(row.id) + registerSuffix() : registerAddress()}>Cancel</a>}
      <Button disabled={saving}>{saving ? "Saving…" : row ? "Save changes" : "Add partner"}</Button>
    </div>
  </form>;
  return onClose ? <Dialog title={title} pending={saving} onClose={onClose}>{form}</Dialog> : <>
    {canView && <RegisterBack />}
    <h1>{title}</h1>{form()}
  </>;
}

function Roster({ id }: { id: string }) {
  const { value, error } = useResource<PartnerPlacement[]>(
    profile(id) + "/deployments?status=Active",
  );
  if (error) return <Notice text={error} />;
  if (!value)
    return (
      <LoadingSkeleton label="Loading current deployments…"><div className="scroll"><TableSkeleton columns={rosterColumns} /></div></LoadingSkeleton>
    );
  if (!value.length)
    return <p className="state">No employees are currently deployed here.</p>;
  return (
    <div className="scroll">
      <table className="responsive-records">
        <thead>
          <tr>
            {rosterColumns.map(column => <th key={column} scope="col">{column}</th>)}
          </tr>
        </thead>
        <tbody>
          {value.map((row) => (
            <tr key={row.id}>
              <td data-label="Employee">
                <a className="person" href={`/employees/${row.employeeId}`}>
                  {row.name}
                </a>
              </td>
              <td data-label="Identifier" className="code">{row.identifier}</td>
              <td data-label="Start date"><time dateTime={row.start}>{formatDay(row.start)}</time></td>
              <td data-label="Planned end"><time dateTime={row.end}>{formatDay(row.end)}</time></td>
              <td data-label="Status"><span className={"badge " + row.status.toLowerCase()}>{row.status}</span></td>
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
  if (!value) return <LoadingSkeleton label="Loading history…"><div className="scroll"><TableSkeleton columns={historyColumns} /></div></LoadingSkeleton>;
  if (!value.length) return <p>No deployment history yet.</p>;
  return <div className="scroll"><table className="responsive-records">
    <thead><tr>{historyColumns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
    <tbody>{value.map(row => <tr key={row.id}>
      <td data-label="Employee"><a className="person" href={"/employees/" + row.employeeId}>{row.employee}</a></td>
      <td data-label="Start"><time dateTime={row.start}>{formatDay(row.start)}</time></td>
      <td data-label="Planned end"><time dateTime={row.end}>{formatDay(row.end)}</time></td>
      <td data-label="Final day">{row.completedOn ? <time dateTime={row.completedOn}>{formatDay(row.completedOn)}</time> : "—"}</td>
      <td data-label="Status"><span className={"badge " + row.status.toLowerCase()}>{row.status}</span></td>
    </tr>)}</tbody>
  </table></div>;
}

function Details({ row, user }: { row: Partner; user: SessionUser }) {
  const [partner, setPartner] = useState(row);
  const [status, setStatus] = useState(row.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  const [historyOpened, setHistoryOpened] = useState(false);
  const [receipt, setReceipt] = useState("");
  const statusSubmitting = useRef(false);
  const canReadRoster =
    user.grants.includes("employee.view") &&
    user.grants.includes("deployment.view");
  async function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (statusSubmitting.current) return;
    statusSubmitting.current = true;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      setPartner(
        await api<Partner>(profile(row.id) + "/status", "PATCH", { status }),
      );
      setSaved(true);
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
        <h1 tabIndex={-1}>{partner.name}</h1>
        {user.grants.includes("partner.edit") && (
          <Button variant="secondary" onClick={event => { event.currentTarget.focus(); setReceipt(""); setEditing(true); }}>
            <Pencil size={16} aria-hidden="true" /> Edit partner
          </Button>
        )}
      </div>
      {receipt && <p className="receipt" role="status">{receipt}</p>}
      {editing && <PartnerForm row={partner} user={user} onClose={() => setEditing(false)} onSave={updated => {
        setPartner(updated); setStatus(updated.status); setEditing(false); setReceipt("Partner updated.");
      }} />}
      <section className="card form">
        <dl className="grid partner-contacts">
          <div>
            <dt>Contact person</dt>
            <dd>{partner.contactName ?? "—"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{partner.email ?? "—"}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>{partner.phone ?? "—"}</dd>
          </div>
          <div><dt>Status</dt><dd><Badge status={partner.status} /></dd></div>
        </dl>
        {user.grants.includes("partner.manage") && (
          <form className="status-form" onSubmit={saveStatus}>
            <label>
              Partner status
              <Select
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
              </Select>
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
      <PartnerReceivables id={row.id} user={user} />
      {canReadRoster && <>
        <section className="partner-roster">
          <h2>Current roster</h2>
          <p className="muted">As of {formatDay(officeDay())} · Manila</p>
          <Roster id={row.id} />
        </section>
        <details className="card partner-history" onToggle={event => {
          if (event.currentTarget.open) setHistoryOpened(true);
        }}>
          <summary>Deployment history</summary>
          {historyOpened && <DeploymentHistory id={row.id} />}
        </details>
      </>}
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
        <RegisterBack />
        <Notice text={error} />
      </>
    );
  if (!value)
    return <><RegisterBack /><RecordSkeleton label="Loading partner…" fields={4} editing={edit} /></>;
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
        <RegisterBack />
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
        <RegisterBack />
        <Notice text="Page not found." />
      </>
    );
  if (action === "edit" && !user.grants.includes("partner.edit"))
    return (
      <>
        <RegisterBack />
        <Notice text="Your account cannot edit partners." />
      </>
    );
  return <PartnerPage id={id} edit={action === "edit"} user={user} />;
}
