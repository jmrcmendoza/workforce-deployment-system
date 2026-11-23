import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import {
  grantCatalogue, receivableReadGrants, type Grant, type PartnerReceivableSummary,
  type ReceivableDetail, type ReceivableRegister,
} from "@wdms/shared";
import { createApp } from "../src/app.ts";
import { connect } from "../src/db.ts";
import { hashPassword } from "../src/session.ts";

const integration = { skip: !process.env.DATABASE_URL && "Use a disposable migrated PostgreSQL database" };
const draftFields = {
  description: "Quarterly workforce services", amount: "50000.00", billingDate: "2026-10-05",
  dueDate: "2026-10-31", serviceFrom: "2026-07-01", serviceTo: "2026-09-30", reference: "Q3-2026",
};
const reading = [...receivableReadGrants];

async function expectResponse<T>(request: Promise<Response>, status: number): Promise<T> {
  const response = await request;
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body as T;
}

async function fixture(t: TestContext) {
  const db = connect();
  const prefix = randomUUID();
  let now = new Date("2026-11-23T15:59:59.999Z");
  const app = createApp(db, () => now);
  const fixtures = { startsWith: prefix };
  const password = randomUUID();
  const passwordHash = await hashPassword(password);
  t.after(async () => {
    try {
      const where = { receivable: { partner: { name: fixtures } } };
      await db.receivableActivity.deleteMany({ where });
      await db.receivablePayment.deleteMany({ where });
      await db.receivable.deleteMany({ where: { partner: { name: fixtures } } });
      await db.receivableRequest.deleteMany({ where: { actor: { username: fixtures } } });
      await db.partner.deleteMany({ where: { name: fixtures } });
      await db.account.deleteMany({ where: { username: fixtures } });
      await db.role.deleteMany({ where: { name: fixtures } });
    } finally {
      await db.$disconnect();
    }
  });

  async function request(cookie: string, path: string, method = "GET", body?: unknown, key?: string) {
    const headers = new Headers({ cookie, "Content-Type": "application/json" });
    if (key !== undefined) headers.set("Idempotency-Key", key);
    return app.request("/api" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async function login(grants: readonly Grant[]) {
    const username = prefix + randomUUID();
    await db.account.create({ data: { username, passwordHash, role: { create: { name: username, grants: [...grants] } } } });
    const response = await request("", "/session", "POST", { username, password });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    return { username,
      get: (path: string) => request(cookie, path),
      post: (path: string, body: unknown, key: string = randomUUID()) => request(cookie, path, "POST", body, key),
      patch: (path: string, body: unknown) => request(cookie, path, "PATCH", body),
      withoutKey: (path: string, body: unknown) => request(cookie, path, "POST", body),
    };
  }
  const operator = await login([...reading, ...grantCatalogue.Receivables.filter(grant => grant !== "receivable.view")]);
  const makePartner = (name: string, status: "Active" | "Inactive" = "Active") =>
    db.partner.create({ data: { name: prefix + " " + name, status } });
  const partner = await makePartner("North Office");
  const root = "/receivables";
  const summaryPath = `/partners/${partner.id}/receivables/summary`;
  const summary = () => expectResponse<PartnerReceivableSummary>(operator.get(summaryPath), 200);
  const detail = (id: string) => expectResponse<ReceivableDetail>(operator.get(`${root}/${id}`), 200);
  const list = (filters = "") => expectResponse<ReceivableRegister>(operator.get(`${root}?partnerId=${partner.id}${filters}`), 200);
  async function create(extra: Partial<typeof draftFields> & { partnerId?: string } = {}) {
    const { id } = await expectResponse<{ id: string }>(operator.post(root, { partnerId: partner.id, ...draftFields, ...extra }), 201);
    return id;
  }
  async function post(id: string, version = 1) {
    return expectResponse<{ id: string }>(operator.post(`${root}/${id}/post`, { version }), 200);
  }
  const setTime = (time: string) => { now = new Date(time); };
  return { db, request, login, partner, makePartner, operator, root, summaryPath, summary, detail, list, create, post, setTime };
}

test("RCV-1 posts monthly, quarterly and related charges and preserves newer drafts", integration, async t => {
  const { root, operator, create, post, detail, list, summary, partner } = await fixture(t);
  const monthly = await create({ serviceFrom: "2026-09-01", serviceTo: "2026-09-30", amount: "100.01" });
  const quarterly = await create();
  const additional = await create({ amount: "50.25" });
  const discarded = await create({ amount: "10.00" });
  const drafts = await list();
  assert.equal(drafts.total, 4);
  assert.ok(drafts.rows.every(row => row.state === "Draft"));
  assert.equal((await list("&status=open")).total, 0);
  assert.deepEqual(await summary(), { outstanding: "0.00", overdue: "0.00", officeDate: "2026-11-23" });
  const entry = `${root}/${monthly}`;
  await expectResponse(operator.patch(entry, { version: 1, description: "September services" }), 200);
  const updated = await detail(monthly);
  assert.equal(updated.version, 2);
  assert.equal(updated.reference, draftFields.reference);
  await expectResponse(operator.patch(entry, { version: 1, amount: "1.00" }), 409);
  await expectResponse(operator.post(entry + "/post", { version: 1 }), 409);
  await expectResponse(operator.patch(entry, { version: 2, serviceFrom: null }), 400);
  await expectResponse(operator.post(root, { ...draftFields, partnerId: partner.id, dueDate: "2026-10-04" }), 400);
  await expectResponse(operator.post(root, { ...draftFields, partnerId: partner.id, amount: "0.00" }), 400);
  await expectResponse(operator.withoutKey(root, { ...draftFields, partnerId: partner.id }), 400);
  await post(monthly, 2);
  await post(quarterly);
  await post(additional);
  await expectResponse(operator.post(`${root}/${discarded}/discard`, { version: 1 }), 200);
  await expectResponse(operator.post(entry + "/post", { version: 2 }), 409);
  await expectResponse(operator.patch(entry, { version: 2, amount: "500.00" }), 409);
  assert.equal((await list()).total, 4);
  assert.equal((await list("&status=open")).total, 3);
  assert.equal((await list("&status=discarded")).rows[0].id, discarded);
  assert.equal((await summary()).outstanding, "50150.26");
  assert.deepEqual((await detail(monthly)).activity.map(event => event.kind), ["Created", "Edited", "Posted"]);
  const exact = await create({ amount: "9999999999999999.99" });
  assert.equal((await detail(exact)).amount, "9999999999999999.99");
});

test("RCV-2 and RCV-3 reconcile payments and corrections while retaining original history", integration, async t => {
  const { operator, root, summaryPath, makePartner, create, post, detail } = await fixture(t);
  const inactive = await makePartner("Offboarded", "Inactive");
  const id = await create({ partnerId: inactive.id });
  await post(id);
  const path = `${root}/${id}`;
  const totals = () => expectResponse<PartnerReceivableSummary>(operator.get(`/partners/${inactive.id}/receivables/summary`), 200);
  const payment = { amount: "20000.00", receivedOn: "2026-11-23", reference: "ABC" };
  await expectResponse(operator.post(path + "/payments", { ...payment, receivedOn: "2026-11-24" }), 400);
  await expectResponse(operator.post(path + "/payments", payment), 201);
  const partial = await detail(id);
  assert.equal(partial.partnerStatus, "Inactive");
  assert.equal(partial.settlement, "Partially paid");
  assert.equal(partial.outstanding, "30000.00");
  assert.equal((await totals()).overdue, "30000.00");
  assert.equal((await expectResponse<PartnerReceivableSummary>(operator.get(summaryPath), 200)).outstanding, "0.00");
  const paymentId = partial.payments[0].id;
  const wrong = await create();
  await expectResponse(operator.post(`${root}/${wrong}/payments/${paymentId}/reverse`, { reason: "Wrong bill" }), 404);
  await expectResponse(operator.post(path + "/void", { reason: "Wrong bill" }), 409);
  await expectResponse(operator.post(path + "/payments", { ...payment, amount: "30000.01" }), 409);
  await expectResponse(operator.post(path + "/adjustments", { direction: "credit", amount: "30000.01", reason: "Rate correction" }), 409);
  await expectResponse(operator.post(path + "/adjustments", { direction: "credit", amount: "5000", reason: "Rate correction" }), 201);
  assert.equal((await detail(id)).outstanding, "25000.00");
  await expectResponse(operator.post(path + "/adjustments", { direction: "charge", amount: "1.23", reason: "Additional service" }), 201);
  assert.equal((await detail(id)).outstanding, "25001.23");
  await expectResponse(operator.post(path + "/payments", { ...payment, amount: "25001.23" }), 201);
  assert.equal((await detail(id)).settlement, "Settled");
  assert.equal((await totals()).overdue, "0.00");
  const reverse = path + `/payments/${paymentId}/reverse`;
  await expectResponse(operator.post(reverse, { reason: " " }), 400);
  await expectResponse(operator.post(reverse, { reason: "Returned transfer" }), 200);
  await expectResponse(operator.post(reverse, { reason: "Already done" }), 409);
  const reopened = await detail(id);
  assert.equal(reopened.outstanding, "20000.00");
  assert.equal(reopened.amount, "50000.00");
  assert.deepEqual(reopened.payments.find(row => row.id === paymentId), { ...payment, id: paymentId, reversed: true });
  assert.deepEqual(reopened.activity.at(-1), {
    id: reopened.activity.at(-1)?.id, kind: "PaymentReversed", amount: "20000.00", paymentId,
    actor: operator.username, reason: "Returned transfer", at: "2026-11-23T15:59:59.999Z",
  });
  const active = reopened.payments.find(row => !row.reversed)!;
  await expectResponse(operator.post(`${path}/payments/${active.id}/reverse`, { reason: "Rebill" }), 200);
  await expectResponse(operator.post(path + "/void", { reason: "Replace incorrect bill" }), 200);
  const voided = await detail(id);
  assert.equal(voided.state, "Voided");
  assert.equal(voided.amount, "50000.00");
  assert.equal(voided.outstanding, "0.00");
  assert.equal(voided.activity.at(-1)?.reason, "Replace incorrect bill");
  assert.equal((await totals()).outstanding, "0.00");
});

test("RCV-4 combines due date, partner and settlement filters before pagination", integration, async t => {
  const { db, root, operator, partner, makePartner, list, create, post, summary, setTime } = await fixture(t);
  const dueToday = await create({ dueDate: "2026-11-23", amount: "0.30" });
  const paid = await create({ dueDate: "2026-11-23", amount: "10.00" });
  const unrelated = await makePartner("Other office");
  const other = await create({ partnerId: unrelated.id, dueDate: "2026-11-23" });
  const past = await create({ dueDate: "2026-11-22", amount: "0.20" });
  for (const id of [dueToday, paid, other, past]) await post(id);
  await expectResponse(operator.post(`${root}/${dueToday}/payments`, { amount: "0.10", receivedOn: "2026-11-23" }), 201);
  await expectResponse(operator.post(`${root}/${paid}/payments`, { amount: "10.00", receivedOn: "2026-11-23" }), 201);
  const match = "&dueFrom=2026-11-23&dueTo=2026-11-23";
  assert.deepEqual((await list("&dueWindow=before_today")).rows.map(row => row.id), [past]);
  assert.deepEqual((await list("&dueWindow=today_or_later")).rows.map(row => row.id).sort(), [dueToday, paid].sort());
  assert.deepEqual((await list("&dueWindow=today_or_later&status=open")).rows.map(row => row.id), [dueToday]);
  assert.deepEqual((await list(match + "&status=partially_paid")).rows.map(row => row.id), [dueToday]);
  assert.deepEqual((await list(match + "&status=settled")).rows.map(row => row.id), [paid]);
  assert.equal((await list("&dueFrom=2026-11-23")).total, 2);
  assert.equal((await list("&dueTo=2026-11-23")).total, 3);
  const before = await summary();
  assert.deepEqual(before, { outstanding: "0.40", overdue: "0.20", officeDate: "2026-11-23" });
  setTime("2026-11-23T16:00:00.000Z");
  assert.equal((await list("&dueWindow=today_or_later")).total, 0);
  const overdue = await list("&dueWindow=before_today&status=open");
  assert.deepEqual(overdue.rows.map(row => row.id), [past, dueToday]);
  assert.ok(overdue.rows.every(row => row.overdue));
  assert.equal((await summary()).overdue, "0.40");
  for (const query of ["dueFrom=2026-02-30", "dueFrom=2026-11-24&dueTo=2026-11-23", "dueWindow=before_today&dueTo=2026-11-23", "status=overdue"]) {
    await expectResponse(operator.get(root + "?" + query), 400);
  }
  const dueDate = new Date("2026-11-25T00:00:00Z");
  await db.receivable.createMany({ data: Array.from({ length: 26 }, () => ({
    partnerId: partner.id, description: "Pagination fixture", amount: "0.10", billingDate: dueDate, dueDate,
    state: "Posted", postedAt: new Date("2026-11-23T00:00:00Z"),
  })) });
  const first = await list("&dueFrom=2026-11-25");
  const second = await list("&dueFrom=2026-11-25&page=2");
  assert.deepEqual([first.total, first.rows.length, second.total, second.rows.length], [26, 25, 26, 1]);
  const ids = [...first.rows, ...second.rows].map(row => row.id);
  assert.deepEqual(ids, [...new Set(ids)].sort());
  assert.deepEqual(await list("&dueFrom=2026-11-25&page=99"), { page: 99, pageSize: 25, total: 26, rows: [] });
});

test("RCV-5 protects each read and write and recognizes grant revocation on the next request", integration, async t => {
  const { db, request, login, root, summaryPath, partner, create, detail } = await fixture(t);
  const administrator = await db.role.findUniqueOrThrow({ where: { name: "administrator" } });
  assert.ok(grantCatalogue.Receivables.every(grant => administrator.grants.includes(grant)));
  assert.deepEqual((await db.role.findUniqueOrThrow({ where: { name: "hr" } })).grants, ["employee.view", "employee.create", "employee.edit"]);
  const id = await create();
  const path = `${root}/${id}`;
  await expectResponse(request("", root), 401);
  for (const grants of [["partner.view"], ["receivable.view", "receivable.post"]] as const) {
    const denied = await login(grants);
    for (const route of [root, path, summaryPath, root + "/bad-id"]) await expectResponse(denied.get(route), 403);
    await expectResponse(denied.post(path + "/post", { version: 1 }), 403);
  }
  const reader = await login(reading);
  const preparer = await login([...reading, "receivable.create", "receivable.edit"]);
  const poster = await login([...reading, "receivable.post"]);
  const collector = await login([...reading, "receivable.payment.record"]);
  const corrector = await login([...reading, "receivable.correct"]);
  for (const route of [root, path, summaryPath]) await expectResponse(reader.get(route), 200);
  await expectResponse(reader.post(root, {}), 403);
  await expectResponse(reader.patch(path, { version: 1, amount: "1" }), 403);
  await expectResponse(reader.post(path + "/discard", { version: 1 }), 403);
  await expectResponse(preparer.post(path + "/post", { version: 1 }), 403);
  const draft = await expectResponse<{ id: string }>(preparer.post(root, { partnerId: partner.id, ...draftFields }), 201);
  await expectResponse(preparer.post(`${root}/${draft.id}/discard`, { version: 1 }), 200);
  const postingKey = "retry-post-after-revocation";
  await expectResponse(poster.post(path + "/post", { version: 1 }, postingKey), 200);
  await expectResponse(poster.post(path + "/payments", { amount: "1", receivedOn: "2026-11-23" }), 403);
  await expectResponse(collector.post(path + "/payments", { amount: "1", receivedOn: "2026-11-23" }), 201);
  await expectResponse(collector.post(path + "/void", { reason: "Mistake" }), 403);
  await expectResponse(collector.post(path + "/adjustments", { direction: "credit", amount: "1", reason: "Mistake" }), 403);
  const paymentId = (await detail(id)).payments[0].id;
  const reverse = `${path}/payments/${paymentId}/reverse`;
  await expectResponse(collector.post(reverse, { reason: "Mistake" }), 403);
  await expectResponse(corrector.post(reverse, { reason: "Mistake" }), 200);
  await db.role.update({ where: { name: poster.username }, data: { grants: reading } });
  await expectResponse(poster.post(path + "/post", { version: 1 }, postingKey), 403);
  assert.deepEqual((await detail(id)).activity.map(event => event.kind), ["Created", "Posted", "PaymentRecorded", "PaymentReversed"]);
});

test("RCV-6 replays POSTs and serializes payments, credits, reversals and voids", integration, async t => {
  const { operator, root, partner, detail, post, create, db } = await fixture(t);
  const draft = { ...draftFields, partnerId: partner.id, amount: "100" };
  const duplicates = await Promise.all([1, 2].map(() => expectResponse<{ id: string }>(operator.post(root, draft, "same-draft"), 201)));
  assert.equal(duplicates[0].id, duplicates[1].id);
  await expectResponse(operator.post(root, { ...draft, amount: "101" }, "same-draft"), 409);
  const { id } = duplicates[0];
  await post(id);
  const path = `${root}/${id}`;
  const receivedOn = "2026-11-23";
  const charges = await Promise.all([1, 2].map(() => operator.post(path + "/payments", { amount: "70", receivedOn })));
  assert.deepEqual(charges.map(response => response.status).sort(), [201, 409]);
  const afterRace = await detail(id);
  assert.equal(afterRace.outstanding, "30.00");
  assert.equal(afterRace.payments.length, 1);
  const sessionActor = await db.account.findUniqueOrThrow({ where: { username: operator.username } });
  assert.equal(await db.receivableRequest.count({ where: { actorId: sessionActor.id, endpoint: `payment/${id}` } }), 1);
  const retryKey = "retry-after-rollback";
  await expectResponse(operator.post(path + "/payments", { amount: "50", receivedOn }, retryKey), 409);
  await expectResponse(operator.post(path + "/payments", { amount: "10.00", receivedOn }, retryKey), 201);
  await expectResponse(operator.post(path + "/payments", { amount: "10", receivedOn }, retryKey), 201);
  const credit = { amount: "20", direction: "credit", reason: "Adjusted total" };
  const reverse = `${path}/payments/${afterRace.payments[0].id}/reverse`;
  const corrections = await Promise.all([
    operator.post(path + "/adjustments", credit),
    operator.post(reverse, { reason: "Returned" }),
    operator.post(reverse, { reason: "Duplicate reversal" }),
  ]);
  assert.deepEqual(corrections.map(response => response.status).sort(), [200, 201, 409]);
  const result = await detail(id);
  assert.equal(result.outstanding, "70.00");
  assert.deepEqual(result.activity.map(event => event.kind).sort(), ["Created", "Posted", "PaymentRecorded", "PaymentRecorded", "Credit", "PaymentReversed"].sort());

  const next = await create({ amount: "100" });
  await post(next);
  const nextPath = `${root}/${next}`;
  const outcomes = await Promise.all([
    operator.post(nextPath + "/payments", { amount: "1", receivedOn }),
    operator.post(nextPath + "/void", { reason: "Cancelled" }),
  ]);
  assert.equal(outcomes.filter(response => response.status === 409).length, 1);
  const serialized = await detail(next);
  assert.equal(serialized.outstanding, outcomes[0].status === 201 ? "99.00" : "0.00");
});
