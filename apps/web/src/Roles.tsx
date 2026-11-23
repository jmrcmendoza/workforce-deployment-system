import { useRef, useState, type FormEvent } from "react";
import {
  allGrants,
  grantCatalogue,
  initialAdminUsername,
  roleTemplateLabels,
  staffPasswordEditGrant,
  type Grant,
  type RoleGroup,
  type SessionUser,
  type StaffAccount,
} from "@wdms/shared";
import { api, ApiError, writeMessage, useResource } from "./api";
import { LoadingSkeleton, TableSkeleton } from "./components/ui/Skeleton";
import { Button } from "./components/ui/Button";
import { Dialog } from "./components/ui/Dialog";
import { PasswordField } from "./components/ui/PasswordField";
import { Select } from "./components/ui/Select";

function roleLabel(name: string) {
  return Object.hasOwn(roleTemplateLabels, name)
    ? roleTemplateLabels[name as keyof typeof roleTemplateLabels]
    : name;
}

const actionLabels: Partial<Record<Grant, string>> = {
  "employee.manage": "Change status",
  "partner.manage": "Change status",
  "deployment.manage": "Complete deployments",
  "monitoring.manage": "Configure reminders",
  "receivable.view": "View receivables",
  "receivable.create": "Create receivable drafts",
  "receivable.edit": "Edit or discard receivable drafts",
  "receivable.post": "Post receivables",
  "receivable.payment.record": "Record receivable payments",
  "receivable.correct": "Correct posted receivables",
  "administration.manage": "Manage accounts and roles",
  [staffPasswordEditGrant]: "Edit staff passwords",
};

function grantLabel(grant: Grant) {
  const action = grant.split(".")[1];
  return (
    actionLabels[grant] ?? action.charAt(0).toUpperCase() + action.slice(1)
  );
}

function RoleForm({
  role,
  onSave,
  onCancel,
}: {
  role: RoleGroup | null;
  onSave: (saved: RoleGroup) => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const requiredGrant = role?.name === "administrator" ? staffPasswordEditGrant : undefined;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const data = new FormData(event.currentTarget);
    const selected = allGrants.filter((grant) => data.has(grant));
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = role
        ? await api<RoleGroup>(
            "/roles/" + encodeURIComponent(role.name),
            "PATCH",
            { grants: selected },
          )
        : await api<RoleGroup>("/roles", "POST", {
            name: data.get("name"),
            grants: selected,
          });
      onSave(saved);
    } catch (e) {
      setError(writeMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog title={role ? "Edit role group" : "Add role group"} description={role ? roleLabel(role.name) : undefined}
      wide pending={busy} onClose={onCancel}>{cancel => <form className="dialog-form" onSubmit={save}>
      <div className="dialog-body stack">
      {!role && (
        <label className="admin-role-name">
          Role name
          <input name="name" required maxLength={128} disabled={busy} />
        </label>
      )}
      <div className="grid">
        {Object.entries(grantCatalogue).map(([module, grants]) => (
          <fieldset className="grant-group" key={module} disabled={busy}>
            <legend>{module}</legend>
            {grants.map((grant) => (
              <label className="check-control" key={grant}>
                <input
                  type="checkbox"
                  name={grant}
                  defaultChecked={grant === requiredGrant || role?.grants.includes(grant)}
                  disabled={grant === requiredGrant}
                />
                {grantLabel(grant)}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      </div>
      <div className="dialog-actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={cancel}>Cancel</Button>
        <Button disabled={busy}>{busy ? "Saving…" : role ? "Save changes" : "Create role group"}</Button>
      </div>
    </form>}</Dialog>
  );
}

function AdministrationTabs({ page }: { page: "users" | "roles" }) {
  return (
    <nav className="module-nav admin-nav" aria-label="Administration">
      <a href="/users" aria-current={page === "users" ? "page" : undefined}>Staff accounts</a>
      <a href="/roles" aria-current={page === "roles" ? "page" : undefined}>Role groups</a>
    </nav>
  );
}

function Roles({ refreshAccess }: { refreshAccess: () => void }) {
  const roles = useResource<RoleGroup[]>("/roles");
  const [editing, setEditing] = useState<RoleGroup | null>();
  const [notice, setNotice] = useState("");

  function saved(role: RoleGroup) {
    const next = [
      ...(roles.value ?? []).filter((row) => row.name !== role.name),
      role,
    ];
    roles.setValue(next.sort((a, b) => a.name.localeCompare(b.name)));
    setEditing(undefined);
    setNotice(`${roleLabel(role.name)} saved.`);
    refreshAccess();
  }

  return (
    <>
      <div className="title-row">
        <h1 tabIndex={-1} data-results-heading>Administration</h1>
        {roles.value && (
          <Button
            onClick={event => {
              event.currentTarget.focus();
              setNotice("");
              setEditing(null);
            }}
          >
            Add role group
          </Button>
        )}
      </div>
      <AdministrationTabs page="roles" />
      {notice && (
        <p className="admin-notice" role="status">
          {notice}
        </p>
      )}
      {editing !== undefined && (
        <RoleForm
          key={editing?.name ?? ""}
          role={editing}
          onSave={saved}
          onCancel={() => setEditing(undefined)}
        />
      )}
      <section className="card" aria-label="Role groups">
        {roles.error ? (
          <p className="error" role="alert">
            {roles.error}
          </p>
        ) : !roles.value ? (
          <LoadingSkeleton label="Loading role groups…"><TableSkeleton columns={["Role", "Grants", "Actions"]} /></LoadingSkeleton>
        ) : !roles.value.length ? (
          <p className="state">No role groups yet.</p>
        ) : (
          <div>
            <table className="responsive-records">
              <thead>
                <tr>
                  <th scope="col">Role</th>
                  <th scope="col">Grants</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {roles.value.map((role) => (
                  <tr key={role.name}>
                    <td data-label="Role">{roleLabel(role.name)}</td>
                    <td data-label="Grants">{role.grants.length}</td>
                    <td data-label="Actions">
                      <Button
                        type="button"
                        variant="secondary"
                        aria-label={`Edit ${roleLabel(role.name)}`}
                        onClick={event => {
                          event.currentTarget.focus();
                          setNotice("");
                          setEditing(role);
                        }}
                      >
                        Edit
                      </Button>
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

function AccountForm({
  account,
  roles,
  onSave,
  onCancel,
}: {
  account: StaffAccount | null;
  roles: RoleGroup[];
  onSave: (saved: StaffAccount) => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const data = new FormData(event.currentTarget);
    const roleName = data.get("roleName");
    const active = data.has("active");
    const changes = {
      ...(roleName !== account?.roleName && { roleName }),
      ...(active !== account?.active && { active }),
    };
    if (account && Object.keys(changes).length === 0) return onCancel();
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = account
        ? await api<StaffAccount>("/users/" + account.id, "PATCH", changes)
        : await api<StaffAccount>("/users", "POST", {
            username: data.get("username"),
            password: data.get("password"),
            roleName,
          });
      onSave(saved);
    } catch (e) {
      setError(writeMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog title={account ? "Edit staff account" : "Add staff account"}
      description={account?.username ?? "Create a staff login and assign one role group."}
      pending={busy} onClose={onCancel}>{cancel => <form className="dialog-form" onSubmit={save}>
      <div className="dialog-body stack">
        {!account && (
          <>
            <label>
              Username
              <input
                name="username"
                autoComplete="off"
                required
                maxLength={128}
                disabled={busy}
              />
            </label>
            <PasswordField label="Password" autoComplete="new-password" minLength={12}
              help="Use at least 12 characters." disabled={busy} />
          </>
        )}
        <label>
          Role group
          <Select
            name="roleName"
            required
            defaultValue={account?.roleName ?? ""}
            disabled={busy}
          >
            <option value="" disabled>
              Choose a role group
            </option>
            {roles.map((role) => (
              <option key={role.name} value={role.name}>
                {roleLabel(role.name)}
              </option>
            ))}
          </Select>
        </label>
        {account && (
          <label className="check-control">
            <input
              name="active"
              type="checkbox"
              defaultChecked={account.active}
              disabled={busy}
            />
            Active account
          </label>
        )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      </div>
      <div className="dialog-actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={cancel}>Cancel</Button>
        <Button disabled={busy}>{busy ? "Saving…" : account ? "Save changes" : "Create account"}</Button>
      </div>
    </form>}</Dialog>
  );
}

function ChangePasswordAction({ account, onSave }: {
  account: StaffAccount;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const password = new FormData(event.currentTarget).get("password");
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await api<void>(`/users/${account.id}/password`, "PATCH", { password });
      setOpen(false);
      onSave();
    } catch (e) {
      setError(e instanceof ApiError && e.status < 500
        ? e.message
        : "The password change could not be confirmed.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <>
    <Button type="button" variant="secondary" aria-label={`Change password for ${account.username}`}
      onClick={event => {
        event.currentTarget.focus();
        setError("");
        setOpen(true);
      }}>Change password</Button>
    {open && <Dialog title="Change password" description={account.username} pending={busy} onClose={() => setOpen(false)}>
      {cancel => <form className="dialog-form" onSubmit={save}>
        <div className="dialog-body stack">
          <PasswordField label="New password" autoComplete="new-password" minLength={12}
            help="Use at least 12 characters." disabled={busy} />
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <div className="dialog-actions">
          <Button type="button" variant="secondary" disabled={busy} onClick={cancel}>Cancel</Button>
          <Button disabled={busy}>{busy ? "Saving…" : "Change password"}</Button>
        </div>
      </form>}
    </Dialog>}
  </>;
}

function Accounts({ user, refreshAccess }: { user: SessionUser; refreshAccess: () => void }) {
  const accounts = useResource<StaffAccount[]>("/users");
  const roles = useResource<RoleGroup[]>("/roles");
  const [editing, setEditing] = useState<StaffAccount | null>();
  const [notice, setNotice] = useState("");
  const canEdit = Boolean(roles.value?.length);
  const canChangePassword = user.grants.includes(staffPasswordEditGrant);

  function saved(account: StaffAccount) {
    const next = [
      ...(accounts.value ?? []).filter((row) => row.id !== account.id),
      account,
    ];
    accounts.setValue(
      next.sort((a, b) => a.username.localeCompare(b.username)),
    );
    setEditing(undefined);
    setNotice(`${account.username} saved.`);
    refreshAccess();
  }

  return (
    <>
      <div className="title-row">
        <h1 tabIndex={-1} data-results-heading>Administration</h1>
        {accounts.value && canEdit && (
          <Button
            onClick={event => {
              event.currentTarget.focus();
              setNotice("");
              setEditing(null);
            }}
          >
            Add staff account
          </Button>
        )}
      </div>
      <AdministrationTabs page="users" />
      {notice && (
        <p className="admin-notice" role="status">
          {notice}
        </p>
      )}
      {editing !== undefined && roles.value && (
        <AccountForm
          key={editing?.id ?? ""}
          account={editing}
          roles={roles.value}
          onSave={saved}
          onCancel={() => setEditing(undefined)}
        />
      )}
      {roles.error && <p className="error" role="alert">Role choices could not be loaded. {roles.error}</p>}
      {accounts.value && !roles.value && !roles.error && <p className="sr-only" role="status">Loading role groups…</p>}
      <section className="card" aria-label="Staff accounts">
        {accounts.error ? (
          <p className="error" role="alert">
            {accounts.error}
          </p>
        ) : !accounts.value ? (
          <LoadingSkeleton label="Loading staff accounts…"><TableSkeleton columns={["Username", "Role group", "Status", "Actions"]} /></LoadingSkeleton>
        ) : !accounts.value.length ? (
          <p className="state">No staff accounts yet.</p>
        ) : (
          <div>
            <table className="responsive-records">
              <thead>
                <tr>
                  <th scope="col">Username</th>
                  <th scope="col">Role group</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {accounts.value.map((account) => (
                  <tr key={account.id}>
                    <td data-label="Username">{account.username}</td>
                    <td data-label="Role group">{roleLabel(account.roleName)}</td>
                    <td data-label="Status">
                      <span
                        className={account.active ? "badge active" : "badge"}
                      >
                        {account.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td data-label="Actions">
                      {account.username === initialAdminUsername ? "Protected account" : <div className="admin-account-actions">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={!canEdit}
                          aria-label={`Edit ${account.username}`}
                          onClick={event => {
                            event.currentTarget.focus();
                            setNotice("");
                            setEditing(account);
                          }}
                        >
                          Edit
                        </Button>
                        {canChangePassword && (
                          <ChangePasswordAction account={account} onSave={() => {
                            setNotice(`Password changed for ${account.username}.`);
                            if (account.id === user.accountId) refreshAccess();
                          }} />
                        )}
                      </div>}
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

export function Administration({
  page,
  user,
  refreshAccess,
}: {
  page: "users" | "roles";
  user: SessionUser;
  refreshAccess: () => void;
}) {
  return page === "users" ? <Accounts user={user} refreshAccess={refreshAccess} /> : <Roles refreshAccess={refreshAccess} />;
}
