import { useEffect, useState, type FormEvent } from "react";
import { deploymentStatuses, type Deployment, type Employee, type Partner, type SessionUser } from "@wdms/shared";
import { api, message } from "./api";
import { Button } from "./components/ui/Button";

export function Deployments({ user }: { user: SessionUser }) {
  const [rows, setRows] = useState<Deployment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<Deployment | null>(null);
  const [draft, setDraft] = useState({ employeeId: "", partnerId: "", start: "", end: "", notes: "" });
  const [completing, setCompleting] = useState<Deployment | null>(null);
  const [completedOn, setCompletedOn] = useState("");
  const canRead = ["deployment.view", "employee.view", "partner.view"].every(g => user.grants.some(v => v === g));
  async function reload() {
    setRows(await api<Deployment[]>("/deployments"));
  }
  useEffect(() => {
    if (!canRead) { setLoading(false); return; }
    let active = true;
    Promise.all([api<Deployment[]>("/deployments"), api<Employee[]>("/employees?status=Active"), api<Partner[]>("/partners?status=Active")])
      .then(([r, e, p]) => { if (active) { setRows(r); setEmployees(e); setPartners(p); } })
      .catch(e => { if (active) setError(message(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canRead]);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api(editing ? "/deployments/" + editing.id : "/deployments", editing ? "PATCH" : "POST",
        editing ? { start: draft.start, end: draft.end, notes: draft.notes } : draft);
      await reload(); setEditing(null); setDraft({ employeeId: "", partnerId: "", start: "", end: "", notes: "" });
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function complete(event: FormEvent) {
    event.preventDefault(); if (!completing) return;
    setBusy(true); setError("");
    try { await api("/deployments/" + completing.id + "/complete", "POST", { completedOn }); await reload(); setCompleting(null); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  if (!canRead) return <section className="card state">You do not have permission to view deployments.</section>;
  return <>
    <h1>Employee deployments</h1>
    {error && <p className="error" role="alert">{error}</p>}
    {(editing ? user.grants.includes("deployment.edit") : user.grants.includes("deployment.create")) && <section className="card">
      <h2>{editing ? "Edit deployment" : "Book deployment"}</h2>
      <form onSubmit={save}>
        <label>Employee<select required disabled={!!editing || busy} value={draft.employeeId} onChange={e => setDraft({ ...draft, employeeId: e.target.value })}><option value="">Select employee</option>{employees.map(e => <option key={e.id} value={e.id}>{e.identifier} · {e.name}</option>)}</select></label>
        <label>Partner<select required disabled={!!editing || busy} value={draft.partnerId} onChange={e => setDraft({ ...draft, partnerId: e.target.value })}><option value="">Select partner</option>{partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Start<input type="date" required value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} /></label>
        <label>Planned end<input type="date" required min={draft.start} value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} /></label>
        <label>Notes<textarea maxLength={4000} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} /></label>
        <Button disabled={busy || loading}>{busy ? "Saving…" : "Save deployment"}</Button>
        {editing && <button type="button" onClick={() => { setEditing(null); setDraft({ employeeId: "", partnerId: "", start: "", end: "", notes: "" }); }}>Cancel edit</button>}
      </form>
    </section>}
    {completing && <section className="card"><h2>Complete {completing.employee}'s deployment</h2><form onSubmit={complete}><label>Final occupied day<input type="date" required min={completing.start} max={completing.end} value={completedOn} onChange={e => setCompletedOn(e.target.value)} /></label><Button disabled={busy}>Record completion</Button><button type="button" onClick={() => setCompleting(null)}>Cancel</button></form></section>}
    <section className="card"><label>Status<select value={filter} onChange={e => setFilter(e.target.value)}><option value="">All statuses</option>{deploymentStatuses.map(s => <option key={s}>{s}</option>)}</select></label>
      {loading ? <p>Loading deployments…</p> : rows.length === 0 ? <p>No deployments yet.</p> : <table><thead><tr><th>Employee</th><th>Partner</th><th>Start</th><th>Planned end</th><th>Final day</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.filter(r => !filter || r.status === filter).map(row => <tr key={row.id}>
        <td><a href={"/employees/" + row.employeeId}>{row.employee}</a></td><td><a href={"/partners/" + row.partnerId}>{row.partner}</a></td><td>{row.start}</td><td>{row.end}</td><td>{row.completedOn ?? "—"}</td><td>{row.status}</td><td>
          {!row.completedOn && user.grants.includes("deployment.edit") && <button disabled={busy} onClick={() => { setEditing(row); setDraft({ ...row, notes: row.notes ?? "" }); }}>Edit / extend</button>}
          {!row.completedOn && user.grants.includes("deployment.manage") && <button disabled={busy} onClick={() => { setCompleting(row); setCompletedOn(""); }}>Complete</button>}
        </td></tr>)}</tbody></table>}
    </section>
  </>;
}
