import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { reminderReadGrants, type DashboardSummary, type ReminderList } from "@wdms/shared";
import { createApp } from "../src/app.ts";
import { connect, type Database } from "../src/db.ts";
import { reconcileReminders, type Clock } from "../src/expiration.ts";
import { roleTemplates } from "../src/roles.ts";
import { hashPassword } from "../src/session.ts";

const integration = {
  skip: !process.env.DATABASE_URL && "DATABASE_URL must point to a disposable migrated database",
};
const initialCheck = "2026-11-20T16:00:00.000Z";
const date = (day: string) => new Date(day + "T00:00:00Z");
type RequestAsStaff = (path: string) => Promise<Response>;

async function fixture(t: TestContext) {
  const db = connect();
  const prefix = randomUUID();
  let now = new Date(initialCheck);
  const clock: Clock = () => now;
  const app = createApp(db, clock);

  const [settings, previousState, previousResults] = await db.$transaction([
    db.reminderSetting.findUniqueOrThrow({ where: { id: 1 } }),
    db.reminderRunState.findUnique({ where: { id: 1 } }),
    db.reminderResult.findMany(),
  ]).catch(async error => {
    await db.$disconnect();
    throw error;
  });
  // Reminder state is shared by the office. Restore it after each disposable-database case.
  t.after(async () => {
    try {
      await db.$transaction([
        db.reminderRunState.deleteMany(),
        db.reminderResult.deleteMany(),
        db.deployment.deleteMany({ where: { employee: { identifier: { startsWith: prefix } } } }),
        db.employee.deleteMany({ where: { identifier: { startsWith: prefix } } }),
        db.partner.deleteMany({ where: { name: { startsWith: prefix } } }),
        db.account.deleteMany({ where: { username: { startsWith: prefix } } }),
        db.role.deleteMany({ where: { name: { startsWith: prefix } } }),
        db.reminderSetting.update({ where: { id: 1 }, data: { leadDays: settings.leadDays } }),
        ...(previousState ? [db.reminderRunState.create({ data: previousState })] : []),
        db.reminderResult.createMany({ data: previousResults }),
      ]);
    } finally {
      await db.$disconnect();
    }
  });
  await db.$transaction([
    db.reminderRunState.deleteMany(),
    db.reminderResult.deleteMany(),
    db.reminderSetting.update({ where: { id: 1 }, data: { leadDays: 14 } }),
  ]);

  async function login(label: string, grants: readonly string[] = roleTemplates.administrator): Promise<RequestAsStaff> {
    const username = `${prefix}-${label}`;
    const password = randomUUID();
    await db.account.create({
      data: { username, passwordHash: await hashPassword(password), role: { create: { name: username, grants: [...grants] } } },
    });
    const session = await app.request("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(session.status, 200);
    const cookie = session.headers.get("set-cookie")!.split(";")[0];
    return async path => app.request("/api" + path, { headers: { cookie } });
  }

  return { app, db, clock, prefix, login, setDate: (value: string) => { now = new Date(value); } };
}

async function seedOffice(db: Database, prefix: string) {
  const [first, second, upcoming, overdue] = await Promise.all(
    ["Alba Reyes", "Belen Ramos", "Carlo Santos", "Dina Garcia", "Elena Lim"].map((name, index) => db.employee.create({
      data: { name, identifier: `${prefix}-${index + 1}`, status: index === 4 ? "Inactive" : "Active" },
    })),
  );
  const [primary, secondary, inactive] = await Promise.all(
    ["Primary", "Secondary", "Inactive"].map(name => db.partner.create({
      data: { name: `${prefix} ${name}`, status: name === "Inactive" ? "Inactive" : "Active" },
    })),
  );
  const [expiring, expired] = await db.$transaction([
    { employeeId: first.id, partnerId: primary.id, start: date("2026-11-01"), end: date("2026-11-21") },
    { employeeId: overdue.id, partnerId: secondary.id, start: date("2026-10-01"), end: date("2026-10-31") },
    { employeeId: second.id, partnerId: secondary.id, start: date("2026-11-21"), end: date("2026-12-21") },
    { employeeId: upcoming.id, partnerId: primary.id, start: date("2026-11-22"), end: date("2026-12-02") },
    { employeeId: first.id, partnerId: primary.id, start: date("2026-09-01"), end: date("2026-09-30"), completedOn: date("2026-09-25") },
  ].map(data => db.deployment.create({ data })));
  return { first, primary, inactive, expiring, expired };
}

async function read<T>(request: RequestAsStaff, path: string): Promise<T> {
  const response = await request(path);
  assert.equal(response.status, 200);
  return response.json();
}

test("DASH-1 reconciles office totals and counts upcoming-only staff as unassigned", integration, async t => {
  const { db, clock, prefix, login } = await fixture(t);
  await seedOffice(db, prefix);
  await reconcileReminders(db, clock);
  assert.deepEqual(await read<DashboardSummary>(await login("admin"), "/dashboard"), {
    asOf: "2026-11-21",
    checkedAt: initialCheck,
    activeEmployees: 4,
    activePartners: 2,
    activeDeployments: 2,
    unassignedEmployees: 2,
    expiring: 1,
    expired: 1,
  });
});

test("DASH-2 protects names and filters reminder rows independently of office totals", integration, async t => {
  const { app, db, clock, prefix, login } = await fixture(t);
  const { first, primary, inactive, expiring, expired } = await seedOffice(db, prefix);
  await reconcileReminders(db, clock);
  const admin = await login("admin");
  const ceo = await login("ceo", ["dashboard.view"]);
  const employeeOnly = await login("employee", ["employee.view"]);
  const missingPartner = await login("restricted", ["dashboard.view", ...reminderReadGrants.filter(grant => grant !== "partner.view")]);

  assert.equal((await app.request("/api/dashboard")).status, 401);
  assert.equal((await employeeOnly("/dashboard")).status, 403);
  const totals = await read<DashboardSummary>(admin, "/dashboard");
  assert.deepEqual(await read(ceo, "/dashboard"), totals);
  assert.deepEqual(await read(missingPartner, "/dashboard"), totals);
  for (const path of [
    "/reminders?kind=expiring&q=alba",
    `/employees/${first.id}`,
    `/partners/${primary.id}`,
    `/deployments/${expiring.id}`,
  ]) {
    assert.equal((await ceo(path)).status, 403);
  }
  assert.equal((await missingPartner("/reminders?kind=expiring")).status, 403);
  assert.equal((await missingPartner("/reminders?kind=expiring&includeSummary=1")).status, 403);

  const all = await read<ReminderList>(admin, "/reminders?kind=expiring");
  assert.equal(all.checkedAt, totals.checkedAt);
  assert.equal(all.rows.length, totals.expiring);
  assert.equal(all.rows[0].deploymentId, expiring.id);
  const monitor = await login("monitor", [...reminderReadGrants]);
  const snapshot = await read<ReminderList>(monitor, "/reminders?kind=expiring&q=no-match&includeSummary=1");
  assert.deepEqual(snapshot, { ...all, rows: [], summary: { leadDays: 14, expiring: totals.expiring, expired: totals.expired } });
  assert.equal((await monitor("/settings/reminders")).status, 403);
  assert.equal((await monitor("/dashboard")).status, 403);
  for (const q of [" aLba ", first.identifier.toUpperCase()]) {
    const query = new URLSearchParams({ kind: "expiring", q, partnerId: primary.id });
    assert.deepEqual(await read<ReminderList>(admin, `/reminders?${query}`), all);
  }
  const overdue = await read<ReminderList>(admin, "/reminders?kind=expired&q=dina");
  assert.equal(overdue.rows.length, totals.expired);
  assert.equal(overdue.rows[0].deploymentId, expired.id);
  for (const filter of ["q=no-match", "q=%25", `partnerId=${inactive.id}`]) {
    assert.deepEqual(await read<ReminderList>(admin, `/reminders?kind=expiring&${filter}`), { ...all, rows: [] });
  }
  assert.equal((await admin("/reminders?kind=expired&partnerId=bad-id")).status, 400);
  assert.deepEqual(await read(admin, "/dashboard"), totals);
});

test("DASH-3 distinguishes first check pending, a successful empty check, and a missed Manila day", integration, async t => {
  const { db, clock, login, setDate } = await fixture(t);
  const admin = await login("admin");
  const counts = { activeEmployees: 0, activePartners: 0, activeDeployments: 0, unassignedEmployees: 0 };
  assert.deepEqual(await read(admin, "/dashboard"), {
    ...counts, asOf: "2026-11-21", checkedAt: null, expiring: null, expired: null,
  });
  const listPath = "/reminders?kind=expired";
  assert.deepEqual(await read(admin, listPath), {
    kind: "expired", status: "unavailable", checkedAt: null, officeDate: null, rows: [],
  });
  const summaryPath = listPath + "&includeSummary=1";
  assert.deepEqual((await read<ReminderList>(admin, summaryPath)).summary, { leadDays: 14, expiring: null, expired: null });

  await reconcileReminders(db, clock);
  const current = { ...counts, asOf: "2026-11-21", checkedAt: initialCheck, expiring: 0, expired: 0 };
  assert.deepEqual(await read(admin, "/dashboard"), current);
  const emptyList = { kind: "expired", status: "current", officeDate: current.asOf, checkedAt: initialCheck, rows: [] };
  assert.deepEqual(await read(admin, listPath), emptyList);
  assert.deepEqual((await read<ReminderList>(admin, summaryPath)).summary, { leadDays: 14, expiring: 0, expired: 0 });

  setDate("2026-11-21T16:00:00.000Z");
  assert.deepEqual(await read(admin, "/dashboard"), { ...current, asOf: "2026-11-22" });
  assert.deepEqual(await read(admin, listPath), { ...emptyList, status: "stale" });
  assert.deepEqual(await read<ReminderList>(admin, summaryPath), { ...emptyList, status: "stale", summary: { leadDays: 14, expiring: 0, expired: 0 } });
});
