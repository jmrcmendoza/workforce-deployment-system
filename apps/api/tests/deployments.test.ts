import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { allGrants } from "@wdms/shared";
import { assignmentStatus, officeDate } from "../src/deployment-dates.ts";
import { booking } from "../src/deployments.ts";
import { connect } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { hashPassword } from "../src/session.ts";

test("DEP-1 inclusive dates and four lifecycle statuses", () => {
  const today = new Date("2027-01-16T00:00:00Z");
  const row = { start: new Date("2027-01-10"), end: new Date("2027-01-15"), completedOn: null };
  assert.equal(assignmentStatus(row, today), "Expired");
  assert.equal(assignmentStatus({ ...row, end: today }, today), "Active");
  assert.equal(assignmentStatus({ ...row, completedOn: row.end }, today), "Completed");
  assert.equal(assignmentStatus({ ...row, start: new Date("2027-01-17"), end: new Date("2027-01-20") }, today), "Upcoming");
  assert.equal(booking.safeParse({ employeeId: randomUUID(), partnerId: randomUUID(), start: "2027-02-30", end: "2027-03-01" }).success, false);
});

test("DEP-2 / DEP-3 concurrent bookings, extensions, completion, histories and grants", { skip: !process.env.DATABASE_URL && "DATABASE_URL must point to a disposable migrated database" }, async t => {
  const db = connect(); const app = createApp(db); const prefix = randomUUID();
  t.after(async () => {
    try {
      await db.deployment.deleteMany({ where: { employee: { identifier: prefix } } });
      await db.employee.deleteMany({ where: { identifier: prefix } });
      await db.partner.deleteMany({ where: { name: prefix } });
      await db.account.deleteMany({ where: { username: { startsWith: prefix } } });
      await db.role.deleteMany({ where: { name: { startsWith: prefix } } });
    } finally { await db.$disconnect(); }
  });
  const employee = await db.employee.create({ data: { identifier: prefix, name: prefix } });
  const partners = await Promise.all([0, 1].map(() => db.partner.create({ data: { name: prefix } })));
  async function login(viewer = false) {
    const username = prefix + String(viewer); const password = randomUUID();
    await db.account.create({ data: { username, passwordHash: await hashPassword(password), role: { create: { name: username, grants: viewer ? ["deployment.view", "employee.view", "partner.view"] : [...allGrants] } } } });
    const res = await app.request("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
    assert.equal(res.status, 200);
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    return (path: string, method = "GET", body?: unknown) => app.request("/api" + path, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  const hr = await login(); const viewer = await login(true);
  const date = (offset: number) => new Date(officeDate().getTime() + offset * 86400000).toISOString().slice(0, 10);
  const input = { employeeId: employee.id, partnerId: partners[0].id, start: date(-10), end: date(5) };
  const responses = await Promise.all([hr("/deployments", "POST", input), hr("/deployments", "POST", { ...input, partnerId: partners[1].id })]);
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
  assert.equal((await responses.find(r => r.status === 409)!.json()).code, "deployment_overlap");
  assert.equal(await db.deployment.count({ where: { employeeId: employee.id } }), 1);
  const created = await responses.find(r => r.status === 201)!.json();
  const future = await hr("/deployments", "POST", { ...input, start: date(6), end: date(10) });
  assert.equal(future.status, 201);
  assert.equal((await hr("/deployments/" + created.id, "PATCH", { end: date(6) })).status, 409);
  assert.equal((await db.deployment.findUniqueOrThrow({ where: { id: created.id } })).end.toISOString().slice(0, 10), date(5));
  assert.equal((await hr("/deployments/" + created.id + "/complete", "POST", { completedOn: date(0) })).status, 400);
  for (let i = 0; i < 2; i++) assert.equal((await hr("/deployments/" + created.id + "/complete", "POST", { completedOn: date(-1) })).status, 200);
  const single = { ...input, start: date(0), end: date(0) };
  assert.equal((await hr("/deployments", "POST", single)).status, 201);
  assert.equal((await hr("/deployments", "POST", single)).status, 409);
  assert.equal((await viewer("/deployments", "POST", { ...input, start: date(20), end: date(20) })).status, 403);
  const history = await (await hr("/employees/" + employee.id + "/deployments")).json();
  const partnerHistory = await (await hr("/partners/" + created.partnerId + "/deployments")).json();
  const a = history.find((r: {id: string}) => r.id === created.id);
  const b = partnerHistory.find((r: {id: string}) => r.id === created.id);
  for (const key of ["start", "end", "completedOn", "status"]) assert.equal(a[key], b[key]);
  assert.equal(a.end, date(5)); assert.equal(a.completedOn, date(-1));
  async function filtered(filters: URLSearchParams) {
    const response = await hr("/deployments?" + filters);
    assert.equal(response.status, 200);
    return (await response.json()).map((row: { id: string }) => row.id);
  }
  const occupied = new URLSearchParams({ employeeId: employee.id, status: "Completed", from: date(-1), to: date(-1) });
  assert.deepEqual(await filtered(occupied), [created.id]);
  occupied.set("from", date(0));
  occupied.set("to", date(5));
  assert.deepEqual(await filtered(occupied), []);
  assert.equal((await hr("/deployments/" + created.id, "PATCH", { notes: "changed" })).status, 409);
});
