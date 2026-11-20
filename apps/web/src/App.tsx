import { useEffect, useState, type FormEvent } from "react";
import { Layers3, LogOut } from "lucide-react";
import type { SessionUser } from "@wdms/shared";
import { api, ApiError, message } from "./api";
import { Button } from "./components/ui/Button";
import { Deployments } from "./Deployments";
import { Partners } from "./Partners";
import { Employees } from "./Employees";
import { canViewReminders, Reminders } from "./Reminders";
import {
  authorizedDraft,
  EmployeeDraftContext,
  type EmployeeDraft,
} from "./employeeDraft";

export function App() {
  const [user, setUser] = useState<SessionUser | null>();
  const [draft, remember] = useState<EmployeeDraft>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<SessionUser>("/session")
      .then(setUser)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) setUser(null);
        else setError(message(e));
      });
    const expire = () => {
      setUser(null);
      setError("Your session expired. Sign in to continue.");
    };
    window.addEventListener("session-expired", expire);
    return () => window.removeEventListener("session-expired", expire);
  }, []);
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
    remember(undefined);
    setBusy(true);
    try {
      await api("/session", "DELETE");
      window.location.assign("/employees");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const canViewEmployees = user?.grants.includes("employee.view");
  const canViewPartners = user?.grants.includes("partner.view");
  const canCreatePartners = user?.grants.includes("partner.create");
  const canViewDeployments = user?.grants.includes("deployment.view");
  const canOpenReminders = user && (canViewReminders(user) || user.grants.includes("monitoring.manage"));
  const partnerHome = canViewPartners ? "/partners" : "/partners/new";
  const home = canViewEmployees ? "/employees"
    : canViewPartners || canCreatePartners ? partnerHome
    : canOpenReminders ? "/reminders" : "/employees";
  const path = location.pathname === "/" ? home : location.pathname;
  const deployments = /^\/deployments(?:\/|$)/.test(path);
  const partners = /^\/partners(?:\/|$)/.test(path);
  const reminders = /^\/reminders(?:\/|$)/.test(path);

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
        {user && (canViewEmployees || canViewPartners || canCreatePartners || canViewDeployments || canOpenReminders) && (
          <nav className="module-nav" aria-label="Staff modules">
            {canViewEmployees && (
              <a
                href="/employees"
                aria-current={!partners && !deployments && !reminders ? "page" : undefined}
              >
                Employees
              </a>
            )}
            {(canViewPartners || canCreatePartners) && (
              <a
                href={partnerHome}
                aria-current={partners ? "page" : undefined}
              >
                {canViewPartners ? "Business partners" : "Add partner"}
              </a>
            )}
            {canViewDeployments && <a href="/deployments" aria-current={deployments ? "page" : undefined}>Deployments</a>}
            {canOpenReminders && <a href="/reminders" aria-current={reminders ? "page" : undefined}>Contract expiration</a>}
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
        ) : reminders ? (
          <Reminders user={user} />
        ) : deployments ? (
          <Deployments user={user} />
        ) : partners ? (
          <Partners user={user} path={path} />
        ) : (
          <EmployeeDraftContext.Provider value={{ draft, remember }}>
            <Employees user={user} />
          </EmployeeDraftContext.Provider>
        )}
      </main>
    </>
  );
}
