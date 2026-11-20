import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import {
  allGrants,
  type Assignment,
  type Grant,
  type Partner,
  type PartnerPlacement,
} from "@wdms/shared";
import { createApp } from "../src/app.ts";
import { connect } from "../src/db.ts";
import { officeDate } from "../src/deployment-dates.ts";
import { hashPassword } from "../src/session.ts";

async function fixture(t: TestContext) {
  const db = connect();
  const app = createApp(db);
  const prefix = randomUUID();
  const password = randomUUID();
  const passwordHash = await hashPassword(password);
  t.after(async () => {
    try {
      const name = { startsWith: prefix };
      await db.deployment.deleteMany({ where: { partner: { name } } });
      await db.partner.deleteMany({ where: { name } });
      await db.employee.deleteMany({ where: { identifier: name } });
      await db.account.deleteMany({ where: { username: name } });
      await db.role.deleteMany({ where: { name } });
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
    await db.account.create({
      data: {
        username: name,
        passwordHash,
        role: { create: { name, grants: [...grants] } },
      },
    });
    const response = await request("", "/session", "POST", {
      username: name,
      password,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(new Set((await response.json()).grants), new Set(grants));
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    return (path: string, method?: string, body?: unknown) =>
      request(cookie, path, method, body);
  }

  const hr = await login(allGrants);
  const partner = (name: string) =>
    db.partner.create({ data: { name: prefix + " " + name } });
  const employee = (name: string) =>
    db.employee.create({
      data: {
        identifier: prefix + "-" + randomUUID().slice(0, 8),
        name,
      },
    });
  const today = officeDate();
  const date = (offset: number) =>
    new Date(today.getTime() + offset * 86_400_000);
  return { db, prefix, request, login, hr, partner, employee, date };
}

test("PAR-1 partner directory validates fields and preserves historical links across edits", async (t) => {
  const { db, prefix, request, login, hr, partner, employee, date } =
    await fixture(t);
  const before = await partner("North% Office");
  const staff = await employee("Previous employee");
  await db.deployment.create({
    data: {
      partnerId: before.id,
      employeeId: staff.id,
      start: date(-30),
      end: date(-10),
      completedOn: date(-11),
    },
  });
  const url = "/partners/" + before.id;
  const read = await hr(url);
  assert.equal(read.status, 200);
  assert.equal((await read.json()).status, "Active");
  assert.equal((await request("", "/partners")).status, 401);
  const missing = await hr("/partners/" + randomUUID());
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Partner not found." });
  assert.equal((await hr("/partners/invalid")).status, 400);
  assert.equal((await hr("/partners?status=Unknown")).status, 400);
  assert.equal(
    (await hr("/partners", "POST", { name: "  ", code: "x" })).status,
    400,
  );
  assert.equal(
    (await hr("/partners", "POST", { name: prefix, email: "invalid" })).status,
    400,
  );

  const creator = await login(["partner.create"]);
  const response = await creator("/partners", "POST", {
    name: " " + prefix + " South Office ",
  });
  assert.equal(response.status, 201);
  const created: Partner = await response.json();
  assert.equal(created.name, prefix + " South Office");
  assert.equal(created.status, "Active");
  assert.equal(created.contactName, null);
  assert.equal(
    (await creator("/partners", "POST", { name: prefix, status: "Inactive" }))
      .status,
    403,
  );
  assert.equal((await creator("/partners")).status, 403);
  const findCreated = await hr(
    "/partners?status=Active&q=" + encodeURIComponent(prefix + " south"),
  );
  assert.deepEqual(await findCreated.json(), [created]);

  const edited = await hr(url, "PATCH", {
    name: before.name + " Updated",
    contactName: "Alex",
    phone: "09171234567",
    email: "alex@example.com",
  });
  assert.equal(edited.status, 200);
  const after: Partner = await edited.json();
  assert.equal(after.id, before.id);
  assert.equal(after.email, "alex@example.com");
  assert.equal(
    (await hr(url + "/status", "PATCH", { status: "Inactive" })).status,
    200,
  );
  const history: Assignment[] = await (
    await hr("/employees/" + staff.id + "/deployments")
  ).json();
  assert.equal(history[0].partner, after.name);
  assert.deepEqual(
    await (await hr("/partners?status=Active&q=" + prefix)).json(),
    [created],
  );
  assert.deepEqual(
    await (await hr("/partners?status=Inactive&q=" + prefix + "%25")).json(),
    [],
  );
  const inactive: Partner[] = await (
    await hr("/partners?status=Inactive&q=north%25")
  ).json();
  assert.deepEqual(
    inactive.filter((row) => row.id === before.id),
    [{ ...after, status: "Inactive" }],
  );
});

test("PAR-2 blocks deactivation and booking writes independently of edit permission", async (t) => {
  const { db, hr, login, partner, employee, date } = await fixture(t);
  const active = await partner("Pending booking");
  const inactive = await partner("Inactive site");
  const staff = await employee("Assigned employee");
  const activeUrl = "/partners/" + active.id;
  const inactiveUrl = "/partners/" + inactive.id;
  const editor = await login(["partner.edit"]);
  const manager = await login(["partner.manage"]);
  const deactivate = { status: "Inactive" };

  assert.equal((await editor(activeUrl, "PATCH", deactivate)).status, 403);
  assert.equal(
    (await editor(activeUrl + "/status", "PATCH", deactivate)).status,
    403,
  );
  assert.equal(
    (await editor(activeUrl, "PATCH", { phone: "09171234567" })).status,
    200,
  );
  assert.equal(
    (await manager(inactiveUrl + "/status", "PATCH", deactivate)).status,
    200,
  );
  const booking = {
    employeeId: staff.id,
    partnerId: active.id,
    start: date(5),
    end: date(7),
  };
  const placement = await db.deployment.create({ data: booking });

  assert.equal(
    (await manager(activeUrl + "/status", "PATCH", deactivate)).status,
    409,
  );
  assert.equal(
    (await hr(activeUrl, "PATCH", { ...deactivate, phone: null })).status,
    409,
  );
  assert.equal(
    (await db.partner.findUniqueOrThrow({ where: { id: active.id } })).phone,
    "09171234567",
  );
  await assert.rejects(
    db.deployment.create({ data: { ...booking, partnerId: inactive.id } }),
    /Inactive partners cannot be booked/,
  );
  await assert.rejects(
    db.deployment.update({
      where: { id: placement.id },
      data: { partnerId: inactive.id },
    }),
    /Inactive partners cannot be booked/,
  );

  const completed = await db.deployment.create({
    data: {
      employeeId: staff.id,
      partnerId: active.id,
      start: date(-10),
      end: date(10),
      completedOn: date(-1),
    },
  });
  await db.deployment.delete({ where: { id: placement.id } });
  assert.equal(
    (await manager(activeUrl + "/status", "PATCH", deactivate)).status,
    200,
  );
  await assert.rejects(
    db.deployment.update({
      where: { id: completed.id },
      data: { completedOn: null },
    }),
    /Inactive partners cannot be booked/,
  );
  assert.equal(
    (await manager(activeUrl + "/status", "PATCH", { status: "Active" }))
      .status,
    200,
  );
  await db.deployment.update({
    where: { id: completed.id },
    data: { completedOn: null },
  });
});

test("PAR-2 concurrent future booking and deactivation cannot both succeed", async (t) => {
  const { db, hr, partner, employee, date } = await fixture(t);
  const row = await partner("Concurrent booking");
  const staff = await employee("Future employee");
  const data = {
    employeeId: staff.id,
    partnerId: row.id,
    start: date(5),
    end: date(7),
  };

  const [deactivation, booking] = await Promise.allSettled([
    hr("/partners/" + row.id + "/status", "PATCH", { status: "Inactive" }),
    db.deployment.create({ data }),
  ]);
  assert.equal(deactivation.status, "fulfilled");
  const stored = await db.partner.findUniqueOrThrow({
    where: { id: row.id },
    include: { deployments: true },
  });
  if (deactivation.value.status === 200) {
    assert.equal(booking.status, "rejected");
    assert.match(String(booking.reason), /Inactive partners cannot be booked/);
    assert.equal(stored.status, "Inactive");
    assert.equal(stored.deployments.length, 0);
  } else {
    assert.equal(deactivation.value.status, 409);
    assert.equal(booking.status, "fulfilled");
    assert.equal(stored.status, "Active");
    assert.equal(stored.deployments.length, 1);
  }
});

test("PAR-3 roster includes only current placements and requires all three read grants", async (t) => {
  const { db, hr, login, partner, employee, date } = await fixture(t);
  const row = await partner("Roster");
  const other = await partner("Other partner");
  const cases = [
    ["Current", -5, 40, row.id, undefined],
    ["Ends today", -5, 0, row.id, 0],
    ["Upcoming", 1, 10, row.id, undefined],
    ["Expired", -10, -1, row.id, undefined],
    ["Completed early", -10, 10, row.id, -1],
    ["Other partner", -2, 2, other.id, undefined],
  ] as const;
  const expectedIds = [];
  for (const [name, start, end, partnerId, completion] of cases) {
    const staff = await employee(name);
    await db.deployment.create({
      data: {
        employeeId: staff.id,
        partnerId,
        start: date(start),
        end: date(end),
        completedOn: completion === undefined ? null : date(completion),
      },
    });
    if (name === "Current" || name === "Ends today") expectedIds.push(staff.id);
  }
  const path = "/partners/" + row.id;
  const rosterPath = path + "/deployments?status=Active";
  const response = await hr(rosterPath);
  assert.equal(response.status, 200);
  const roster: PartnerPlacement[] = await response.json();
  assert.deepEqual(roster.map((r) => r.employeeId).sort(), expectedIds.sort());
  assert.deepEqual(
    roster.map((r) => r.status),
    ["Active", "Active"],
  );
  assert.equal(
    roster.find((r) => r.name === "Ends today")?.end,
    date(0).toISOString().slice(0, 10),
  );

  for (const grants of [
    ["partner.view"],
    ["partner.view", "employee.view"],
    ["partner.view", "deployment.view"],
    ["employee.view", "deployment.view"],
  ] as const) {
    const reader = await login(grants);
    assert.equal(
      (await reader(path)).status,
      grants.some((g) => g === "partner.view") ? 200 : 403,
    );
    assert.equal((await reader(rosterPath)).status, 403);
  }
});
