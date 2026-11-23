import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { ArrowLeftRight, Building2, CalendarClock, LayoutDashboard, Layers3, LogOut, Menu, ReceiptText, ShieldCheck, UsersRound, X } from "lucide-react";
import { deploymentLinkGrants, type SessionUser } from "@wdms/shared";
import { api, ApiError, message, updateSessionVersion } from "./api";
import { Button } from "./components/ui/Button";
import { PasswordField } from "./components/ui/PasswordField";
import { RecordSkeleton, Skeleton } from "./components/ui/Skeleton";
import { Deployments } from "./Deployments";
import { Partners } from "./Partners";
import { canViewReceivables, Receivables } from "./Receivables";
import { Employees } from "./Employees";
import { canViewReminders, Reminders } from "./Reminders";
import { Administration } from "./Roles";
import { Dashboard } from "./Dashboard";
import { authorizedDraft, EmployeeDraftContext, type EmployeeDraft } from "./employeeDraft";
import { clearListMemory } from "./listReturn";
import { navigateWorkspace, workspaceNavigationEvent } from "./workspaceNavigation";

function AccessDenied() {
  return <>
    <h1 tabIndex={-1}>Access denied</h1>
    <p className="card state">Your account does not have access to this page.</p>
  </>;
}

function destinations(user?: SessionUser | null) {
  const has = (grant: SessionUser["grants"][number]) => user?.grants.includes(grant) ?? false;
  const employees = has("employee.view");
  const partners = has("partner.view");
  return [
    { area: "dashboard", href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, allowed: has("dashboard.view") },
    { area: "employees", href: employees ? "/employees" : "/employees/new", label: employees ? "Employees" : "Add employee", icon: UsersRound, allowed: employees || has("employee.create") },
    { area: "partners", href: partners ? "/partners" : "/partners/new", label: partners ? "Business partners" : "Add partner", icon: Building2, allowed: partners || has("partner.create") },
    { area: "deployments", href: "/deployments", label: "Deployments", icon: ArrowLeftRight, allowed: deploymentLinkGrants.every(has) && (has("deployment.view") || has("deployment.create")) },
    { area: "receivables", href: "/receivables", label: "Receivables", icon: ReceiptText, allowed: Boolean(user && canViewReceivables(user)) },
    { area: "reminders", href: "/reminders", label: "Contract expiration", icon: CalendarClock, allowed: Boolean(user && (canViewReminders(user) || has("monitoring.manage"))) },
    { area: "users", href: "/users", label: "Administration", icon: ShieldCheck, allowed: has("administration.manage") },
  ].filter(item => item.allowed);
}

function allowedAddress(user: SessionUser, path: string) {
  const normalized = path.replace(/\/$/, "") || "/";
  const area = normalized.split("/")[1];
  const grant = (name: SessionUser["grants"][number]) => user.grants.includes(name);
  if (area === "employees" || area === "partners") {
    const subject = area === "employees" ? "employee" : "partner";
    if (normalized === "/" + area + "/new") return grant(`${subject}.create`);
    const record = /^\/(employees|partners)\/[\da-f-]+(\/edit)?$/i.exec(normalized);
    return grant(`${subject}.view`) && (normalized === "/" + area || Boolean(record && (!record[2] || grant(`${subject}.edit`))));
  }
  const item = destinations(user).find(item => item.area === (area === "roles" ? "users" : area));
  if (!item) return false;
  if (area === "receivables") {
    if (normalized === item.href) return true;
    if (normalized === "/receivables/new") return grant("receivable.create");
    const record = /^\/receivables\/[\da-f-]+(\/edit)?$/i.exec(normalized);
    return Boolean(record && (!record[1] || grant("receivable.edit")));
  }
  return normalized === item.href || normalized === "/roles" ||
    (area === "deployments" && /^\/deployments\/[\da-f-]+$/i.test(normalized) && grant("deployment.view"));
}

function Brand({ href }: { href?: string }) {
  const contents = <><span className="logo"><Layers3 size={22} aria-hidden="true" /></span>
    <span>Workforce<small>Deployment System</small></span></>;
  return href ? <a className="brand" href={href}>{contents}</a> : <div className="brand">{contents}</div>;
}

export function App() {
  const [user, setUser] = useState<SessionUser | null>();
  const [draft, remember] = useState<EmployeeDraft>();
  const [restoreEmployeeForm, setRestoreEmployeeForm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwordResetVersion, setPasswordResetVersion] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pathname, setPathname] = useState(location.pathname);
  const pendingAccess = useRef<AbortController | null>(null);
  const lastAccess = useRef<SessionUser>(undefined);
  const submitting = useRef(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const firstDestination = useRef<HTMLAnchorElement>(null);
  const content = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuTrigger.current?.focus({ preventScroll: true });
  }, []);

  const refreshAccess = useCallback((initial = false) => {
    pendingAccess.current?.abort();
    const controller = new AbortController();
    pendingAccess.current = controller;
    api<SessionUser>("/session", "GET", undefined, controller.signal).then(next => {
      if (controller.signal.aborted) return;
      const previous = lastAccess.current;
      if (previous && (previous.accountId !== next.accountId || previous.grants.some(grant => !next.grants.includes(grant)))) {
        clearListMemory(previous.accountId);
      }
      if (previous?.accountId !== next.accountId) updateSessionVersion();
      lastAccess.current = next;
      remember(previous => authorizedDraft(previous, next));
      setUser(next);
      if (initial) setError("");
    }).catch(e => {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 401) {
        updateSessionVersion();
        clearListMemory();
        lastAccess.current = undefined;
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
      updateSessionVersion();
      clearListMemory();
      lastAccess.current = undefined;
      setUser(null);
      setMenuOpen(false);
      setRestoreEmployeeForm(true);
      setError("Your session expired. Sign in to continue.");
    };
    const restorePath = () => { setPathname(location.pathname); setMenuOpen(false); };
    const restoreSession = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      updateSessionVersion();
      setUser(undefined);
      refreshAccess(true);
    };
    window.addEventListener("access-denied", refresh);
    window.addEventListener("session-expired", expire);
    window.addEventListener("popstate", restorePath);
    window.addEventListener(workspaceNavigationEvent, restorePath);
    window.addEventListener("pageshow", restoreSession);
    return () => {
      pendingAccess.current?.abort();
      window.removeEventListener("access-denied", refresh);
      window.removeEventListener("session-expired", expire);
      window.removeEventListener("popstate", restorePath);
      window.removeEventListener(workspaceNavigationEvent, restorePath);
      window.removeEventListener("pageshow", restoreSession);
    };
  }, [refreshAccess]);

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    content.current?.focus({ preventScroll: true });
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    firstDestination.current?.focus();
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      closeMenu();
    }
    const desktop = matchMedia("(min-width: 768px)");
    const resize = () => { if (desktop.matches) setMenuOpen(false); };
    window.addEventListener("keydown", dismiss);
    desktop.addEventListener("change", resize);
    return () => {
      window.removeEventListener("keydown", dismiss);
      desktop.removeEventListener("change", resize);
    };
  }, [menuOpen, closeMenu]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const signedIn = await api<SessionUser>("/session", "POST", Object.fromEntries(data));
      const home = destinations(signedIn)[0]?.href ?? "/";
      if (!allowedAddress(signedIn, location.pathname)) {
        history.replaceState(null, "", home);
        setPathname(home);
      }
      remember(previous => authorizedDraft(previous, signedIn));
      lastAccess.current = signedIn;
      updateSessionVersion();
      setUser(signedIn);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? "Check your username and password and try again." : message(e));
      setPasswordResetVersion(version => version + 1);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function logout() {
    if (submitting.current) return;
    pendingAccess.current?.abort();
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await api("/session", "DELETE");
      updateSessionVersion();
      remember(undefined);
      clearListMemory();
      setUser(null);
      window.location.replace("/");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        updateSessionVersion();
        remember(undefined);
        clearListMemory();
        setUser(null);
      } else setError(message(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (user === undefined) return error ? <main className="session-check">
    <div className="card state"><p role="alert">{error}</p><Button onClick={() => refreshAccess(true)}>Retry</Button></div>
  </main> : <div className="workspace">
    <header className="compact-header"><Brand /></header>
    <aside className="workspace-rail" aria-hidden="true">
      <Brand />
      <div className="session-rail-skeleton">
        <Skeleton className="skeleton-name" /><Skeleton className="skeleton-name" /><Skeleton className="skeleton-name" />
      </div>
    </aside>
    <main className="workspace-content"><RecordSkeleton label="Checking session…" fields={4} /></main>
  </div>;

  if (user === null) return <main className="signin-layout">
    <div className="signin-brand"><Brand /><p>Workforce<br />Deployment<br />System</p><Layers3 className="signin-mark" strokeWidth={0.45} aria-hidden="true" /></div>
    <div className="signin-content">
      <section className="card login">
        <h1>Staff sign in</h1>
        <form onSubmit={login}>
          <label>Username<input name="username" autoComplete="username" required maxLength={128} readOnly={busy} /></label>
          <PasswordField key={passwordResetVersion} label="Password" autoComplete="current-password" readOnly={busy} />
          {error && <p className="error" role="alert">{error}</p>}
          <Button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
        </form>
      </section>
    </div>
  </main>;

  const modules = destinations(user);
  const home = modules[0]?.href ?? "/";
  const path = pathname === "/" ? home : pathname;
  const area = path.split("/")[1];
  const selected = modules.find(module => module.area === (area === "roles" ? "users" : area));
  const pageLabel = selected?.label ?? "Staff workspace";

  const navigate = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link || link.hasAttribute("download") || (link.target && link.target.toLowerCase() !== "_self")) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.hash || (url.pathname !== "/" && !allowedAddress(user, url.pathname))) return;
    event.preventDefault();
    if (pathname === url.pathname) content.current?.focus({ preventScroll: true });
    setMenuOpen(false);
    navigateWorkspace(url.pathname + url.search);
  };

  function staffPage(staff: SessionUser) {
    if (path === "/") return <>
      <h1 tabIndex={-1}>Staff workspace</h1>
      <p className="card state">Your account has no modules assigned.</p>
    </>;
    switch (area) {
      case "users":
      case "roles":
        return selected ? <Administration page={area} user={staff} refreshAccess={refreshAccess} /> : <AccessDenied />;
      case "dashboard":
        return selected ? <Dashboard user={staff} /> : <AccessDenied />;
      case "reminders":
        return selected ? <Reminders user={staff} /> : <AccessDenied />;
      case "deployments":
        return selected ? <Deployments user={staff} path={path} /> : <AccessDenied />;
      case "receivables":
        return allowedAddress(staff, path) ? <Receivables user={staff} path={path} /> : <AccessDenied />;
      case "partners":
        return <Partners user={staff} path={path} />;
      case "employees":
        return <EmployeeDraftContext.Provider value={{ draft, remember }}>
          <Employees user={staff} path={path} restoreEditor={restoreEmployeeForm} />
        </EmployeeDraftContext.Provider>;
      default:
        return <><h1 tabIndex={-1}>Page not found</h1><a className="back" href={home}>Staff workspace</a></>;
    }
  }

  return <div className="workspace" onClick={navigate}>
    <a className="skip-link" href="#workspace-content">Skip to content</a>
    <header className="compact-header">
      <strong>{pageLabel}</strong>
      <button ref={menuTrigger} type="button" className="icon-button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={menuOpen ? closeMenu : () => setMenuOpen(true)}>
        {menuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
      </button>
    </header>
    <aside id="workspace-navigation" className={"workspace-rail" + (menuOpen ? " is-open" : "")}>
      <Brand href={home} />
      <nav aria-label="Staff modules">
        {modules.map(({ area: key, href, label, icon: Icon }, index) =>
          <a key={key} ref={index === 0 ? firstDestination : undefined} href={href} aria-current={selected?.area === key ? "page" : undefined}>
            <Icon size={18} aria-hidden="true" /> {label}
          </a>)}
      </nav>
      <div className="workspace-account">
        <span className="avatar" aria-hidden="true">{user.username.slice(0, 2).toUpperCase()}</span>
        <div><strong>{user.username}</strong><button type="button" onClick={logout} disabled={busy}><LogOut size={14} aria-hidden="true" /> Sign out</button></div>
      </div>
    </aside>
    <main id="workspace-content" ref={content} tabIndex={-1} className="workspace-content">
      <p className="breadcrumb">Workspace / {pageLabel}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <Fragment key={user.accountId + ":" + user.grants.join(",") + ":" + path}>{staffPage(user)}</Fragment>
    </main>
  </div>;
}
