import { useState, type FormEvent } from "react";
import {
  allGrants,
  grantCatalogue,
  roleTemplateLabels,
  type Grant,
  type RoleGroup,
  type StaffAccount,
} from "@wdms/shared";
import { api, message, useResource } from "./api";
import { Button } from "./components/ui/Button";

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
  "administration.manage": "Manage accounts and roles",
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

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const selected = allGrants.filter((grant) => data.has(grant));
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
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form admin-editor" onSubmit={save}>
      <h2>{role ? `Edit ${roleLabel(role.name)}` : "Add role group"}</h2>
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
                  defaultChecked={role?.grants.includes(grant)}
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
      <div className="actions">
        <Button disabled={busy}>{busy ? "Saving…" : "Save role"}</Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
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
        <h1>Role groups</h1>
        {roles.value && editing === undefined && (
          <Button
            onClick={() => {
              setNotice("");
              setEditing(null);
            }}
          >
            Add role group
          </Button>
        )}
      </div>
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
          <p className="state" role="status">
            Loading role groups…
          </p>
        ) : !roles.value.length ? (
          <p className="state">No role groups yet.</p>
        ) : (
          <div className="scroll">
            <table>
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
                    <td>{roleLabel(role.name)}</td>
                    <td>{role.grants.length}</td>
                    <td>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={editing !== undefined}
                        aria-label={`Edit ${roleLabel(role.name)}`}
                        onClick={() => {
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

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const roleName = String(data.get("roleName"));
    const active = data.has("active");
    const changes = {
      ...(roleName !== account?.roleName && { roleName }),
      ...(active !== account?.active && { active }),
    };
    if (account && Object.keys(changes).length === 0) return onCancel();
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
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form admin-editor" onSubmit={save}>
      <h2>{account ? `Edit ${account.username}` : "Add staff account"}</h2>
      <div className="grid">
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
            <label>
              Password <small>At least 12 characters</small>
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={1024}
                disabled={busy}
              />
            </label>
          </>
        )}
        <label>
          Role group
          <select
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
          </select>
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
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <Button disabled={busy}>{busy ? "Saving…" : "Save account"}</Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Accounts({ refreshAccess }: { refreshAccess: () => void }) {
  const accounts = useResource<StaffAccount[]>("/users");
  const roles = useResource<RoleGroup[]>("/roles");
  const [editing, setEditing] = useState<StaffAccount | null>();
  const [notice, setNotice] = useState("");
  const canEdit = Boolean(roles.value?.length) && editing === undefined;
  const error = accounts.error ?? roles.error;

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
        <h1>Staff accounts</h1>
        {accounts.value && canEdit && (
          <Button
            onClick={() => {
              setNotice("");
              setEditing(null);
            }}
          >
            Add staff account
          </Button>
        )}
      </div>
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
      <section className="card" aria-label="Staff accounts">
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : !accounts.value || !roles.value ? (
          <p className="state" role="status">
            Loading staff accounts…
          </p>
        ) : !accounts.value.length ? (
          <p className="state">No staff accounts yet.</p>
        ) : (
          <div className="scroll">
            <table>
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
                    <td>{account.username}</td>
                    <td>{roleLabel(account.roleName)}</td>
                    <td>
                      <span
                        className={account.active ? "badge active" : "badge"}
                      >
                        {account.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={!canEdit}
                        aria-label={`Edit ${account.username}`}
                        onClick={() => {
                          setNotice("");
                          setEditing(account);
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

export function Administration({
  page,
  refreshAccess,
}: {
  page: "users" | "roles";
  refreshAccess: () => void;
}) {
  return (
    <>
      <nav className="module-nav admin-nav" aria-label="Administration">
        <a href="/users" aria-current={page === "users" ? "page" : undefined}>
          Staff accounts
        </a>
        <a href="/roles" aria-current={page === "roles" ? "page" : undefined}>
          Role groups
        </a>
      </nav>
      {page === "users" ? (
        <Accounts refreshAccess={refreshAccess} />
      ) : (
        <Roles refreshAccess={refreshAccess} />
      )}
    </>
  );
}
