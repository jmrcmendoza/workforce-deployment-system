import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { allGrants, maxReminderLeadDays, reminderReadGrants, type ReminderKind, type ReminderList } from "@wdms/shared";
import { createApp } from "../src/app.ts";
import { connect } from "../src/db.ts";
import { officeDate } from "../src/deployment-dates.ts";
import { classifyReminder, reconcileReminders, startReminderScheduler, type Clock } from "../src/expiration.ts";
import { hashPassword } from "../src/session.ts";

const date = (value: string) => new Date(value + "T00:00:00Z");
type StaffRequest = (path: string, method?: string, body?: unknown) => Promise<Response>;

test("EXP-1 classifies inclusive office dates at 14 and zero days", () => {
  const clock = new Date("2026-12-31T16:00:00Z");
  const today = officeDate(clock);
  assert.equal(today.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(officeDate(new Date(clock.getTime() - 1)).toISOString(), "2026-12-31T00:00:00.000Z");

  const active = { start: date("2026-12-20"), completedOn: null };
  const rows = [
    ...["2026-12-31", "2027-01-01", "2027-01-15", "2027-01-16"].map(end => ({ ...active, end: date(end) })),
    { ...active, start: date("2027-01-02"), end: date("2027-01-08") },
    { ...active, end: date("2027-01-06"), completedOn: date("2026-12-29") },
  ];
  const classify = (leadDays: number) => rows.map(row => classifyReminder(row, today, leadDays));
  assert.deepEqual(classify(14), [
    { kind: "expired", daysRemaining: -1 },
    { kind: "expiring", daysRemaining: 0 },
    { kind: "expiring", daysRemaining: 14 },
    null, null, null,
  ]);
  assert.deepEqual(classify(0), [
    { kind: "expired", daysRemaining: -1 },
    { kind: "expiring", daysRemaining: 0 },
    null, null, null, null,
  ]);
});

const integration = { skip: !process.env.DATABASE_URL && "DATABASE_URL must point to a disposable migrated database" };

async function fixture(t: TestContext, clock: Clock) {
  const db = connect();
  const prefix = randomUUID();
  const [settings, previousState, previousRows] = await db.$transaction([
    db.reminderSetting.findFirstOrThrow(),
    db.reminderRunState.findFirst(),
    db.reminderResult.findMany(),
  ]).catch(async error => {
    await db.$disconnect();
    throw error;
  });

  // Run state is office-wide. The API test script runs files serially on a disposable database.
  async function resetReminders(leadDays: number) {
    await db.$transaction([
      db.reminderRunState.deleteMany(),
      db.reminderResult.deleteMany(),
      db.reminderSetting.update({ where: { id: settings.id }, data: { leadDays } }),
    ]);
  }
  t.after(async () => {
    try {
      await resetReminders(settings.leadDays);
      await db.deployment.deleteMany({ where: { employee: { identifier: { startsWith: prefix } } } });
      await db.employee.deleteMany({ where: { identifier: { startsWith: prefix } } });
      await db.partner.deleteMany({ where: { name: prefix } });
      await db.account.deleteMany({ where: { username: { startsWith: prefix } } });
      await db.role.deleteMany({ where: { name: { startsWith: prefix } } });
      if (previousState) {
        await db.$transaction([
          db.reminderRunState.create({ data: previousState }),
          db.reminderResult.createMany({ data: previousRows }),
        ]);
      }
    } finally {
      await db.$disconnect();
    }
  });
  await resetReminders(14);
  const app = createApp(db, clock);
  const partner = await db.partner.create({ data: { name: prefix } });
  let sequence = 0;

  async function employee() {
    return db.employee.create({ data: { identifier: prefix + "-" + ++sequence, name: "Test Employee " + sequence } });
  }
  async function placement(end: string, start = "2026-12-20", completedOn?: string) {
    const person = await employee();
    const row = await db.deployment.create({
      data: { employeeId: person.id, partnerId: partner.id, start: date(start), end: date(end), completedOn: completedOn && date(completedOn) },
    });
    return { ...row, person };
  }
  async function login(grants: readonly string[] = allGrants): Promise<StaffRequest> {
    const username = prefix + "-" + ++sequence;
    const password = randomUUID();
    await db.account.create({
      data: { username, passwordHash: await hashPassword(password), role: { create: { name: username, grants: [...grants] } } },
    });
    const signedIn = await app.request("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(signedIn.status, 200);
    const cookie = signedIn.headers.get("set-cookie")!.split(";")[0];
    return async (path: string, method = "GET", body?: unknown) => app.request("/api" + path, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  return { app, db, login, employee, partner, placement };
}

async function read(api: StaffRequest, kind: ReminderKind): Promise<ReminderList> {
  const response = await api("/reminders?kind=" + kind);
  assert.equal(response.status, 200);
  return response.json();
}

test("EXP-1 publishes January 1 boundary cases to the named lists", integration, async t => {
  const clock = () => new Date("2026-12-31T16:00:00Z");
  const { db, login, placement } = await fixture(t, clock);
  const admin = await login();
  const deployments = await Promise.all([
    placement("2026-12-31"), placement("2027-01-01"), placement("2027-01-15"), placement("2027-01-16"),
    placement("2027-01-08", "2027-01-02"), placement("2027-01-06", "2026-12-20", "2026-12-29"),
  ]);
  async function kinds() {
    const [expiring, expired] = await Promise.all([read(admin, "expiring"), read(admin, "expired")]);
    const byId = new Map([expiring, expired].flatMap(list => list.rows.map(row => [row.deploymentId, list.kind] as const)));
    return deployments.map(row => byId.get(row.id) ?? null);
  }
  await reconcileReminders(db, clock);
  assert.deepEqual(await kinds(), ["expired", "expiring", "expiring", null, null, null]);
  assert.equal((await admin("/settings/reminders", "PATCH", { leadDays: 0 })).status, 200);
  assert.deepEqual(await kinds(), ["expired", "expiring", null, null, null, null]);
});

test("EXP-2 retries, rolls back and catches up on startup after downtime", integration, async t => {
  let now = new Date("2026-12-31T16:01:00Z");
  const clock = () => now;
  const { db, login, placement } = await fixture(t, clock);
  const viewer = await login(reminderReadGrants);
  const row = await placement("2027-01-01");
  await reconcileReminders(db, clock);
  const lastGood = await read(viewer, "expiring");
  assert.equal(lastGood.rows.find(result => result.deploymentId === row.id)?.daysRemaining, 0);
  now = new Date("2027-01-01T07:00:00Z");
  await reconcileReminders(db, clock);
  assert.deepEqual(await read(viewer, "expiring"), lastGood);
  assert.equal(await db.reminderResult.count({ where: { deploymentId: row.id } }), 1);

  now = new Date("2027-01-01T16:05:00Z");
  // Fail the final write so the transaction must also undo the result replacement.
  await db.$executeRaw`ALTER TABLE "ReminderRunState" ADD CONSTRAINT fail_expiration_test
    CHECK ("officeDate" < DATE '2027-01-02')`;
  try {
    await assert.rejects(reconcileReminders(db, clock), /fail_expiration_test/);
    const afterFailedRun = await read(viewer, "expiring");
    assert.equal(afterFailedRun.checkedAt, lastGood.checkedAt);
    assert.deepEqual(afterFailedRun.rows, lastGood.rows);
    assert.equal(afterFailedRun.status, "stale");
  } finally {
    await db.$executeRaw`ALTER TABLE "ReminderRunState" DROP CONSTRAINT fail_expiration_test`;
  }

  const scheduler = startReminderScheduler(db, clock);
  try {
    await scheduler.initialCheck;
    const state = await db.reminderRunState.findFirstOrThrow();
    assert.equal(state.checkedAt.toISOString(), now.toISOString());
  } finally {
    await scheduler.stop();
  }
  const caughtUp = await read(viewer, "expired");
  assert.equal(caughtUp.status, "current");
  assert.equal(caughtUp.officeDate, "2027-01-02");
  assert.equal(caughtUp.rows.find(result => result.deploymentId === row.id)?.daysRemaining, -1);
  await reconcileReminders(db, () => new Date("2026-12-31T21:00:00Z"));
  assert.deepEqual(await read(viewer, "expired"), caughtUp);
});

test("EXP-2 a renewal queued behind reconciliation replaces the obsolete result", integration, async t => {
  let now = new Date("2026-12-31T16:00:00Z");
  const clock = () => now;
  const { db, login, placement, employee, partner } = await fixture(t, clock);
  const admin = await login();
  const row = await placement("2027-01-01");
  await reconcileReminders(db, clock);
  now = new Date("2027-01-01T16:00:00Z");

  let signalLockAcquired!: () => void;
  const lockAcquired = new Promise<void>(resolve => { signalLockAcquired = resolve; });
  let reconcile!: Promise<void>;
  let renewal!: Promise<Response>;
  await db.$transaction(async tx => {
    await tx.$executeRaw`LOCK TABLE "ReminderResult" IN ACCESS EXCLUSIVE MODE`;
    reconcile = reconcileReminders(db, () => {
      signalLockAcquired();
      return now;
    });
    await lockAcquired;
    renewal = admin("/deployments/" + row.id, "PATCH", { end: "2027-01-25" });
    for (let attempt = 0; attempt < 100; attempt++) {
      const [lock] = await tx.$queryRaw<{ waiting: boolean }[]>`
        SELECT EXISTS (
          SELECT FROM pg_locks WHERE locktype = 'advisory' AND classid = 150177644 AND objid = 4 AND NOT granted
        ) AS waiting`;
      if (lock.waiting) return;
      await delay(20);
    }
    assert.fail("Renewal did not wait for the reconciliation lock.");
  });
  await reconcile;
  assert.equal((await renewal).status, 200);
  for (const kind of ["expiring", "expired"] as const) {
    assert.equal((await read(admin, kind)).rows.some(result => result.deploymentId === row.id), false);
  }

  const person = await employee();
  const booking = await admin("/deployments", "POST", {
    employeeId: person.id, partnerId: partner.id, start: "2027-01-01", end: "2027-01-04",
  });
  assert.equal(booking.status, 201);
  const booked = await booking.json();
  assert.equal((await read(admin, "expiring")).rows.find(result => result.deploymentId === booked.id)?.daysRemaining, 2);
  assert.equal((await admin("/deployments/" + booked.id + "/complete", "POST", { completedOn: "2027-01-01" })).status, 200);
  assert.equal((await read(admin, "expiring")).rows.some(result => result.deploymentId === booked.id), false);
});

test("EXP-3 validates settings, applies grants and reports missing and stale snapshots", integration, async t => {
  let now = new Date("2026-12-31T16:00:00Z");
  const clock = () => now;
  const { app, db, login, placement } = await fixture(t, clock);
  const admin = await login();
  const hr = await login(reminderReadGrants);
  const noMonitoring = await login(["deployment.view", "employee.view", "partner.view"]);
  const noPartner = await login(["monitoring.view", "deployment.view", "employee.view"]);
  const manageOnly = await login(["monitoring.manage"]);

  assert.equal((await app.request("/api/reminders?kind=expired")).status, 401);
  assert.equal((await noMonitoring("/reminders?kind=expired")).status, 403);
  assert.equal((await noPartner("/reminders?kind=expired")).status, 403);
  assert.equal((await manageOnly("/reminders?kind=expired")).status, 403);
  assert.equal((await hr("/reminders?kind=all")).status, 400);
  assert.deepEqual(await read(hr, "expired"), {
    kind: "expired", checkedAt: null, officeDate: null, status: "unavailable", rows: [],
  });
  assert.equal((await hr("/settings/reminders")).status, 403);
  assert.deepEqual(await (await manageOnly("/settings/reminders")).json(), { leadDays: 14 });

  const row = await placement("2027-01-10");
  await reconcileReminders(db, clock);
  const lastGood = await read(hr, "expiring");
  const result = lastGood.rows.find(item => item.deploymentId === row.id);
  assert.equal(result?.employeeIdentifier, row.person.identifier);
  assert.equal(result?.end, "2027-01-10");
  assert.equal(result?.daysRemaining, 9);
  for (const leadDays of [-1, 1.5, "7", maxReminderLeadDays + 1]) {
    assert.equal((await admin("/settings/reminders", "PATCH", { leadDays })).status, 400);
  }
  assert.equal((await hr("/settings/reminders", "PATCH", { leadDays: 7 })).status, 403);
  assert.deepEqual(await (await admin("/settings/reminders")).json(), { leadDays: 14 });
  assert.deepEqual(await read(hr, "expiring"), lastGood);

  now = new Date("2027-01-01T07:00:00Z");
  const saved = await admin("/settings/reminders", "PATCH", { leadDays: 7 });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { leadDays: 7 });
  const current = await read(hr, "expiring");
  assert.equal(current.status, "current");
  assert.equal(current.checkedAt, now.toISOString());
  assert.equal(current.rows.some(item => item.deploymentId === row.id), false);

  now = new Date("2027-01-01T16:00:00Z");
  assert.deepEqual(await read(hr, "expiring"), { ...current, status: "stale" });
});
