import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import {
  employeeGrants,
  type Assignment,
  type Employee,
  type Grant,
} from "@wdms/shared";
import { createApp } from "../src/app.ts";
import { connect } from "../src/db.ts";
import { hashPassword } from "../src/session.ts";

// The suite owns only the fixture rows it creates. Run against a migrated disposable DB.
async function fixture(t: TestContext) {
  const db = connect();
  const app = createApp(db);
  const prefix = randomUUID();
  const ids: string[] = [];
  const partners: string[] = [];
  const password = randomUUID();
  const passwordHash = await hashPassword(password);
  t.after(async () => {
    try {
      await db.deployment.deleteMany({ where: { employeeId: { in: ids } } });
      await db.employee.deleteMany({ where: { id: { in: ids } } });
      await db.partner.deleteMany({ where: { id: { in: partners } } });
      await db.account.deleteMany({
        where: { username: { startsWith: prefix } },
      });
      await db.role.deleteMany({ where: { name: { startsWith: prefix } } });
    } finally {
      await db.$disconnect();
    }
  });
  function request(
    cookie: string,
    path: string,
    method = "GET",
    body?: unknown,
  ) {
    return app.request("/api" + path, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  async function login(grants: readonly Grant[]) {
    const name = prefix + randomUUID();
    const account = await db.account.create({
      data: {
        username: name,
        passwordHash,
        role: {
          create: { name, grants: [...grants] },
        },
      },
    });
    const login = await request("", "/session", "POST", {
      username: name,
      password,
    });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).accountId, account.id);
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await (await request(cookie, "/session")).json()).accountId, account.id);
    return (path: string, method?: string, body?: unknown) =>
      request(cookie, path, method, body);
  }
  const hr = await login([...employeeGrants, "partner.view"]);
  async function create(identifier: string, name: string) {
    const res = await hr("/employees", "POST", {
      identifier,
      name,
      status: "Active",
    });
    assert.equal(res.status, 201);
    const row: Employee = await res.json();
    ids.push(row.id);
    return row;
  }
  async function place(
    employeeId: string,
    start: string,
    end: string,
    completedOn?: string,
  ) {
    const partner = await db.partner.create({ data: { name: "North Office" } });
    partners.push(partner.id);
    return db.deployment.create({
      data: {
        employeeId,
        partnerId: partner.id,
        start: new Date(start),
        end: new Date(end),
        completedOn: completedOn ? new Date(completedOn) : null,
      },
    });
  }
  return { db, create, hr, place, login, request, prefix };
}

test("EMP-1 preserves identifiers, rejects duplicates and searches literal characters", async (t) => {
  const { db, create, hr, prefix } = await fixture(t);
  const employee = await create("0017", prefix + " Cruz%");
  assert.equal(employee.identifier, "0017");
  assert.equal(employee.email, null);
  assert.equal(employee.phone, null);
  const other = await create(prefix, prefix + "_Reyes");
  for (const [term, expected] of [
    ["0017", employee],
    [prefix + " cruz", employee],
    ["%", employee],
    ["_", other],
  ] as const) {
    const res = await hr(
      "/employees?status=Active&q=" + encodeURIComponent(term),
    );
    assert.equal(res.status, 200);
    const rows: Employee[] = await res.json();
    assert.deepEqual(
      rows
        .filter((r) => [employee.id, other.id].includes(r.id))
        .map((r) => r.id),
      [expected.id],
    );
  }
  const duplicate = await hr("/employees", "POST", {
    identifier: "0017",
    name: "Other",
    status: "Inactive",
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual((await duplicate.json()).fieldErrors, { identifier: "This employee identifier is already in use." });
  assert.equal(await db.employee.count({ where: { identifier: "0017" } }), 1);
  assert.equal(
    (
      await hr("/employees", "POST", {
        identifier: 17,
        name: "Other",
        status: "Active",
      })
    ).status,
    400,
  );
});

test("EMP-2 blocks outstanding placements and preserves completed history across edits and status changes", async (t) => {
  const { db, hr, create, place, login, prefix } = await fixture(t);
  const future = await create(prefix + "-F", "Reserved employee");
  await place(future.id, "2099-01-01", "2099-02-01");
  const inactive = { status: "Inactive" };
  const path = "/employees/" + future.id;
  assert.equal((await hr(path + "/status", "PATCH", inactive)).status, 409);
  assert.equal(
    (await hr(path, "PATCH", { ...inactive, name: "Should roll back" })).status,
    409,
  );
  assert.deepEqual(await (await hr(path)).json(), future);

  // The stored final occupied day is inclusive, even if completion was entered early.
  const occupied = await create(prefix + "-C", "Currently assigned employee");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  await place(occupied.id, today, today, today);
  assert.equal(
    (await hr("/employees/" + occupied.id + "/status", "PATCH", inactive))
      .status,
    409,
  );

  const previous = await create(prefix + "-P", "Previous employee");
  const url = "/employees/" + previous.id;
  const placement = await place(
    previous.id,
    "2020-03-01",
    "2020-03-31",
    "2020-03-28",
  );
  const editor = await login(["employee.view", "employee.edit"]);
  assert.equal((await editor(url, "PATCH", inactive)).status, 403);
  assert.equal((await editor(url + "/status", "PATCH", inactive)).status, 403);
  assert.equal((await editor(url + "/deployments")).status, 403);
  const edited = await editor(url, "PATCH", { identifier: prefix + "-new" });
  assert.equal(edited.status, 200);
  assert.equal(((await edited.json()) as Employee).id, previous.id);
  assert.equal((await hr(url + "/status", "PATCH", inactive)).status, 200);
  const booking = {
    employeeId: previous.id,
    partnerId: placement.partnerId,
    start: new Date("2099-01-01"),
    end: new Date("2099-01-02"),
  };
  await assert.rejects(
    db.deployment.create({ data: booking }),
    /Inactive employees cannot be booked/,
  );
  assert.equal(
    (await hr(url + "/status", "PATCH", { status: "Active" })).status,
    200,
  );
  await db.deployment.create({ data: booking });
  const employeeOnly = await login(employeeGrants);
  assert.equal((await employeeOnly(url + "/deployments")).status, 403);
  const historyResponse = await hr(url + "/deployments");
  assert.equal(historyResponse.status, 200);
  const history: Assignment[] = await historyResponse.json();
  assert.deepEqual(
    history.map((h) => h.status),
    ["Upcoming", "Completed"],
  );
  assert.deepEqual(history[1], {
    id: placement.id,
    partner: "North Office",
    start: "2020-03-01",
    end: "2020-03-31",
    completedOn: "2020-03-28",
    status: "Completed",
  });
});

test("EMP-2 checks employee eligibility when completion changes extend occupancy", async (t) => {
  const { db, hr, create, place, prefix } = await fixture(t);
  const employee = await create(prefix, "Previously assigned employee");
  const placement = await place(employee.id, "2020-01-01", "2099-12-31", "2020-01-05");
  const path = "/employees/" + employee.id + "/status";
  const where = { id: placement.id };
  assert.equal((await hr(path, "PATCH", { status: "Inactive" })).status, 200);

  const earlier = new Date("2020-01-04");
  await db.deployment.update({ where, data: { completedOn: earlier } });
  for (const completedOn of [new Date("2099-01-01"), null]) {
    await assert.rejects(
      db.deployment.update({ where, data: { completedOn } }),
      /Inactive employees cannot be booked/,
    );
  }
  assert.deepEqual((await db.deployment.findUniqueOrThrow({ where })).completedOn, earlier);
  assert.equal((await hr(path, "PATCH", { status: "Active" })).status, 200);
  await db.deployment.update({ where, data: { completedOn: null } });
  assert.equal((await hr(path, "PATCH", { status: "Inactive" })).status, 409);
});

test("EMP-3 HR saves a phone and filters inactive staff while an employee reader cannot write", async (t) => {
  const { request, create, hr, login } = await fixture(t);
  assert.equal((await request("", "/employees")).status, 401);
  const row = await create("0017", "Alex Cruz");
  const path = "/employees/" + row.id;
  const edit = await hr(path, "PATCH", { phone: "09170000017" });
  assert.equal(edit.status, 200);
  assert.equal(
    (await hr(path + "/status", "PATCH", { status: "Inactive" })).status,
    200,
  );
  assert.deepEqual(
    (
      (await (
        await hr("/employees?q=0017&status=Inactive")
      ).json()) as Employee[]
    ).map((r) => r.id),
    [row.id],
  );
  assert.deepEqual(
    await (await hr("/employees?q=0017&status=Active")).json(),
    [],
  );
  assert.deepEqual(await (await hr(path + "/deployments")).json(), []);
  const reader = await login(["employee.view"]);
  assert.equal(
    ((await (await reader(path)).json()) as Employee).phone,
    "09170000017",
  );
  for (const [endpoint, method, body] of [
    [path, "PATCH", { phone: null }],
    [path + "/status", "PATCH", { status: "Active" }],
    [
      "/employees",
      "POST",
      { name: "Test", identifier: "99", status: "Active" },
    ],
    [path + "/deployments", "GET", undefined],
  ] as const) {
    assert.equal((await reader(endpoint, method, body)).status, 403);
  }
  assert.equal((await reader("/employees/" + randomUUID())).status, 404);
  assert.equal((await reader("/session", "DELETE")).status, 204);
  assert.equal((await reader(path)).status, 401);
});
