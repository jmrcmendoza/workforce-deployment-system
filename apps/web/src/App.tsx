import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Layers3, LogOut } from "lucide-react";
import { deploymentLinkGrants, type SessionUser } from "@wdms/shared";
import { api, ApiError, message } from "./api";
import { Button } from "./components/ui/Button";
import { Deployments } from "./Deployments";
import { Partners } from "./Partners";
import { Employees } from "./Employees";
import { canViewReminders, Reminders } from "./Reminders";
import { Administration } from "./Roles";
import { Dashboard } from "./Dashboard";
import {
  authorizedDraft,
  EmployeeDraftContext,
  type EmployeeDraft,
} from "./employeeDraft";

function AccessDenied() {
  return (
    <>
      <h1>Access denied</h1>
      <p className="card state">
        Your account does not have access to this page.
      </p>
    </>
  );
}

export function App() {
  const [user, setUser] = useState<SessionUser | null>();
  const [draft, remember] = useState<EmployeeDraft>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingAccess = useRef<AbortController | null>(null);
  const refreshAccess = useCallback((initial = false) => {
    pendingAccess.current?.abort();
    const controller = new AbortController();
    pendingAccess.current = controller;
    api<SessionUser>("/session", "GET", undefined, controller.signal)
      .then((signedIn) => {
        if (controller.signal.aborted) return;
        remember((previous) => authorizedDraft(previous, signedIn));
        setUser(signedIn);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) {
          setUser(null);
          if (!initial) setError("Your session expired. Sign in to continue.");
        } else setError(message(e));
      });
  }, []);

  useEffect(() => {
    refreshAccess(true);
    const refresh = () => refreshAccess();
    const expire = () => {
      pendingAccess.current?.abort();
      setUser(null);
      setError("Your session expired. Sign in to continue.");
    };
    window.addEventListener("access-denied", refresh);
    window.addEventListener("session-expired", expire);
    return () => {
      pendingAccess.current?.abort();
      window.removeEventListener("access-denied", refresh);
      window.removeEventListener("session-expired", expire);
    };
  }, [refreshAccess]);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const signedIn = await api<SessionUser>(
        "/session",
        "POST",
        Object.fromEntries(data),
      );
      remember((previous) => authorizedDraft(previous, signedIn));
      setUser(signedIn);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    pendingAccess.current?.abort();
    remember(undefined);
    setBusy(true);
    try {
      await api("/session", "DELETE");
      window.location.assign("/");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const has = (grant: SessionUser["grants"][number]) =>
    user?.grants.includes(grant) ?? false;
  const canViewEmployees = has("employee.view");
  const canViewPartners = has("partner.view");
  const canOpenDeployments =
    deploymentLinkGrants.every(has) &&
    (has("deployment.view") || has("deployment.create"));
  const canOpenReminders =
    user && (canViewReminders(user) || has("monitoring.manage"));
  const canAdminister = has("administration.manage");
  const modules = [
    {
      area: "employees",
      href: canViewEmployees ? "/employees" : "/employees/new",
      label: canViewEmployees ? "Employees" : "Add employee",
      allowed: canViewEmployees || has("employee.create"),
    },
    {
      area: "partners",
      href: canViewPartners ? "/partners" : "/partners/new",
      label: canViewPartners ? "Business partners" : "Add partner",
      allowed: canViewPartners || has("partner.create"),
    },
    {
      area: "deployments",
      href: "/deployments",
      label: "Deployments",
      allowed: canOpenDeployments,
    },
    {
      area: "reminders",
      href: "/reminders",
      label: "Contract expiration",
      allowed: canOpenReminders,
    },
    {
      area: "dashboard",
      href: "/dashboard",
      label: "Dashboard",
      allowed: has("dashboard.view"),
    },
    {
      area: "users",
      href: "/users",
      label: "Administration",
      allowed: canAdminister,
    },
  ].filter((module) => module.allowed);
  const home = modules[0]?.href ?? "/";
  const path = location.pathname === "/" ? home : location.pathname;
  const area = path.split("/")[1];
  const administration = area === "users" || area === "roles";

  function staffPage(staff: SessionUser) {
    switch (area) {
      case "users":
      case "roles":
        return canAdminister ? (
          <Administration page={area} refreshAccess={refreshAccess} />
        ) : (
          <AccessDenied />
        );
      case "dashboard":
        return has("dashboard.view") ? <Dashboard user={staff} /> : <AccessDenied />;
      case "reminders":
        return canOpenReminders ? <Reminders user={staff} /> : <AccessDenied />;
      case "deployments":
        return canOpenDeployments ? (
          <Deployments user={staff} />
        ) : (
          <AccessDenied />
        );
      case "partners":
        return <Partners user={staff} path={path} />;
      case "":
        return (
          <>
            <h1>Staff workspace</h1>
            <p className="card state">Your account has no modules assigned.</p>
          </>
        );
      default:
        return (
          <EmployeeDraftContext.Provider value={{ draft, remember }}>
            <Employees user={staff} />
          </EmployeeDraftContext.Provider>
        );
    }
  }

  return (
    <>
      <header className="masthead">
        <div className="bar">
          <a className="brand" href={home}>
            <span className="logo">
              <Layers3 size={23} />
            </span>
            <span>
              Workforce <small>Deployment System</small>
            </span>
          </a>
          {user && (
            <div className="account">
              <span>{user.username}</span>
              <button onClick={logout} disabled={busy} aria-label="Sign out">
                <LogOut size={17} />
              </button>
            </div>
          )}
        </div>
      </header>
      <main>
        {user && modules.length > 0 && (
          <nav className="module-nav" aria-label="Staff modules">
            {modules.map((module) => (
              <a
                key={module.area}
                href={module.href}
                aria-current={
                  module.area === area ||
                  (module.area === "users" && administration)
                    ? "page"
                    : undefined
                }
              >
                {module.label}
              </a>
            ))}
          </nav>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {user === undefined ? (
          <section className="card state">
            {error ? (
              <Button onClick={() => location.reload()}>Retry</Button>
            ) : (
              "Checking session…"
            )}
          </section>
        ) : user === null ? (
          <section className="card login">
            <h1>Staff sign in</h1>
            <form onSubmit={login}>
              <label>
                Username
                <input
                  name="username"
                  autoComplete="username"
                  required
                  maxLength={128}
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={1024}
                />
              </label>
              <Button disabled={busy}>
                {busy ? "Signing in…" : "Sign in"}
              </Button>
            </form>
          </section>
        ) : (
          <Fragment key={user.accountId + ":" + user.grants.join(",")}>
            {staffPage(user)}
          </Fragment>
        )}
      </main>
    </>
  );
}
