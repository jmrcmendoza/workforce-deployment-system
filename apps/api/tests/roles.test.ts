import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { grantCatalogue, initialAdminUsername, resolveGrants, staffPasswordEditGrant } from "@wdms/shared";
import { createApp } from "../src/app.ts";
import { connect } from "../src/db.ts";
import { millisecondsPerDay, officeDate } from "../src/deployment-dates.ts";
import { initializeRoleTemplates, provisionAccount, roleTemplates } from "../src/roles.ts";
import { hashPassword } from "../src/session.ts";

const integration = {
  skip: !process.env.DATABASE_URL && "DATABASE_URL must point to a disposable migrated database",
};
const json = { "content-type": "application/json" };

function fixture(t: TestContext) {
  const db = connect();
  const app = createApp(db);
  const prefix = randomUUID();
  t.after(async () => {
    try {
      await db.deployment.deleteMany({
        where: { employee: { identifier: { startsWith: prefix } } },
      });
      await db.employee.deleteMany({
        where: { identifier: { startsWith: prefix } },
      });
      await db.partner.deleteMany({ where: { name: { startsWith: prefix } } });
      await db.account.deleteMany({
        where: { username: { startsWith: prefix } },
      });
      await db.role.deleteMany({ where: { name: { startsWith: prefix } } });
    } finally {
      await db.$disconnect();
    }
  });

  async function signIn(username: string, password: string) {
    return app.request("/api/session", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ username, password }),
    });
  }

  async function login(username: string, password: string) {
    const response = await signIn(username, password);
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    const request = (path: string, method = "GET", body?: unknown) =>
      app.request("/api" + path, {
        method,
        headers: { ...json, cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    return { request, user: await response.json() };
  }

  return { db, app, prefix, signIn, login };
}

test(
  "AUTH-1 resolves current module grants and invalidates logged-out and expired cookies",
  integration,
  async (t) => {
    const { db, prefix, login } = fixture(t);
    const password = randomUUID();
    const account = await db.account.create({
      data: {
        username: prefix,
        passwordHash: await hashPassword(password),
        role: {
          create: {
            name: prefix,
            grants: ["partner.view", "dashboard.view", "unknown.grant", "partner.view"],
          },
        },
      },
    });
    const { request, user } = await login(account.username, password);
    assert.deepEqual(user, {
      accountId: account.id,
      username: account.username,
      grants: ["partner.view", "dashboard.view"],
    });
    assert.deepEqual(await (await request("/session")).json(), user);
    const before = await request("/partners");
    assert.equal(before.status, 200);

    const nextRole = await db.role.create({
      data: { name: `${prefix}-next`, grants: ["employee.view"] },
    });
    await db.account.update({
      where: { id: account.id },
      data: { roleName: nextRole.name },
    });
    const afterGrantRemoval = await request("/partners");
    assert.equal(afterGrantRemoval.status, 403);
    assert.deepEqual(await (await request("/session")).json(), {
      ...user,
      grants: ["employee.view"],
    });
    assert.equal((await request("/session", "DELETE")).status, 204);
    assert.equal((await request("/session")).status, 401);
    assert.equal(await db.session.count({ where: { accountId: account.id } }), 0);

    const expired = await login(account.username, password);
    await db.session.updateMany({
      where: { accountId: account.id },
      data: { expiresAt: new Date(0) },
    });
    assert.equal((await expired.request("/employees")).status, 401);
  },
);

test(
  "AUTH-2 retires unused defaults and preserves custom and assigned roles",
  integration,
  async (t) => {
    const { db, prefix } = fixture(t);
    const password = randomUUID();
    const previousAdmin = [
      "employee.view", "employee.create", "employee.edit", "employee.manage",
      "partner.view", "partner.create", "partner.edit", "partner.manage",
      "deployment.view", "deployment.create", "deployment.edit", "deployment.manage",
      "monitoring.view", "monitoring.manage",
    ];
    const previousHr = previousAdmin.filter((grant) => grant !== "monitoring.manage");
    const legacyViewer = ["partner.view"];
    const migration = readFileSync(
      new URL(
        "../prisma/migrations/20261121050000_authentication_roles/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const seedMigration = readFileSync(
      new URL(
        "../prisma/migrations/20261121060000_seed_initial_roles/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const retireMigration = readFileSync(
      new URL(
        "../prisma/migrations/20261121070000_remove_unused_role_defaults/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const passwordGrantMigration = readFileSync(
      new URL("../prisma/migrations/20261122100000_staff_password_edit_grant/migration.sql", import.meta.url),
      "utf8",
    );
    const rollback = new Error("Roll back template fixtures");

    // The built-in names are shared. Restore their prior state by rolling back the test transaction.
    await assert.rejects(
      db.$transaction(async (tx) => {
        await tx.role.deleteMany({
          where: { name: "ceo", accounts: { none: {} } },
        });
        const assignedCeo = await tx.role.findUnique({
          where: { name: "ceo" },
        });
        await tx.role.createMany({
          data: { name: "ceo", grants: ["dashboard.view"] },
          skipDuplicates: true,
        });
        for (const [name, grants] of [
          ["administrator", previousAdmin],
          ["hr", previousHr],
          ["viewer", legacyViewer],
        ] as const) {
          await tx.role.upsert({
            where: { name },
            create: { name, grants },
            update: { grants },
          });
        }
        const hr = await tx.account.create({
          data: {
            username: `${prefix}-hr`,
            roleName: "hr",
            passwordHash: await hashPassword(password),
          },
        });
        await tx.$executeRawUnsafe(migration);
        await tx.$executeRawUnsafe(seedMigration);
        await tx.$executeRawUnsafe(retireMigration);
        await tx.$executeRawUnsafe(passwordGrantMigration);
        await tx.$executeRawUnsafe(passwordGrantMigration);
        await initializeRoleTemplates(tx);
        const readGrants = async (name: string) =>
          (await tx.role.findUniqueOrThrow({ where: { name } })).grants;
        assert.deepEqual(
          resolveGrants(await readGrants("administrator")),
          resolveGrants(roleTemplates.administrator.filter(grant => !grantCatalogue.Receivables.some(receivableGrant => receivableGrant === grant))),
        );
        assert.equal((await readGrants("administrator")).filter(grant => grant === staffPasswordEditGrant).length, 1);
        assert.deepEqual(resolveGrants(await readGrants("hr")), resolveGrants(roleTemplates.hr));
        assert.deepEqual(await readGrants("viewer"), legacyViewer);
        assert.deepEqual(
          await tx.role.findUnique({ where: { name: "ceo" } }),
          assignedCeo,
        );
        assert.equal((await tx.account.findUniqueOrThrow({ where: { id: hr.id } })).roleName, "hr");

        const stockViewer = ["employee.view", "partner.view"];
        const viewer = await tx.account.create({
          data: {
            username: `${prefix}-viewer`,
            roleName: "viewer",
            passwordHash: await hashPassword(password),
          },
        });
        await tx.role.update({
          where: { name: "viewer" },
          data: { grants: stockViewer },
        });
        await tx.role.update({
          where: { name: "hr" },
          data: { grants: ["employee.view"] },
        });
        const customAdminGrants = ["administration.manage", "partner.view"];
        await tx.role.update({ where: { name: "administrator" }, data: { grants: customAdminGrants } });
        await tx.$executeRawUnsafe(migration);
        await tx.$executeRawUnsafe(seedMigration);
        await tx.$executeRawUnsafe(retireMigration);
        await tx.$executeRawUnsafe(passwordGrantMigration);
        assert.equal((await initializeRoleTemplates(tx)).count, 0);
        assert.deepEqual(await readGrants("administrator"), [...customAdminGrants, staffPasswordEditGrant]);
        assert.deepEqual(await readGrants("hr"), ["employee.view"]);
        assert.deepEqual(await readGrants("viewer"), stockViewer);
        assert.equal(
          (await tx.account.findUniqueOrThrow({ where: { id: viewer.id } })).roleName,
          "viewer",
        );

        const bootstrap = {
          username: `${prefix}-bootstrap`,
          roleName: "administrator",
          password,
        };
        const first = await provisionAccount(tx, bootstrap);
        const credentials = await tx.account.findUniqueOrThrow({
          where: { id: first.id },
        });
        assert.deepEqual(
          await provisionAccount(tx, { ...bootstrap, password: randomUUID() }),
          first,
        );
        assert.equal(
          (await tx.account.findUniqueOrThrow({ where: { id: first.id } })).passwordHash,
          credentials.passwordHash,
        );
        throw rollback;
      }),
      (error) => error === rollback,
    );
  },
);

test(
  "AUTH-2 administrators can manage account access and validated custom groups",
  integration,
  async (t) => {
    const { db, app, prefix, signIn, login } = fixture(t);
    const password = randomUUID();
    const admin = await db.account.create({
      data: {
        username: `${prefix}-admin`,
        passwordHash: await hashPassword(password),
        role: {
          create: {
            name: `${prefix}-admin`,
            grants: ["administration.manage"],
          },
        },
      },
    });
    const { request } = await login(admin.username, password);
    assert.equal((await app.request("/api/users")).status, 401);
    assert.equal((await request("/roles")).status, 200);

    const roleName = `${prefix} Employee / reader`;
    const rolePath = "/roles/" + encodeURIComponent(roleName);
    const role = { name: roleName, grants: ["employee.view"] };
    const createdRole = await request("/roles", "POST", role);
    assert.equal(createdRole.status, 201);
    assert.deepEqual(await createdRole.json(), role);
    assert.equal((await request("/roles", "POST", role)).status, 409);
    assert.equal(
      (
        await request(rolePath, "PATCH", {
          grants: ["partner.view", "unknown.grant"],
        })
      ).status,
      400,
    );
    assert.deepEqual(
      (await db.role.findUniqueOrThrow({ where: { name: roleName } })).grants,
      role.grants,
    );
    assert.equal((await request("/roles/missing", "PATCH", { grants: [] })).status, 404);

    const username = `${prefix}-staff`;
    const fields = { username, password, roleName };
    assert.equal((await request("/users", "POST", { ...fields, roleName: "missing" })).status, 404);
    const createdUser = await request("/users", "POST", fields);
    assert.equal(createdUser.status, 201);
    const { id, ...details } = await createdUser.json();
    assert.deepEqual(details, { username, active: true, roleName });
    assert.equal((await request("/users", "POST", fields)).status, 409);
    assert.equal((await request("/users/" + randomUUID(), "PATCH", { active: false })).status, 404);
    const users = await (await request("/users")).json();
    assert.deepEqual(
      users.find((entry: { id: string }) => entry.id === id),
      { id, ...details },
    );
    assert.notEqual((await db.account.findUniqueOrThrow({ where: { id } })).passwordHash, password);

    const staff = await login(username, password);
    assert.deepEqual(staff.user.grants, ["employee.view"]);
    assert.equal((await staff.request("/employees")).status, 200);
    assert.equal((await staff.request("/users")).status, 403);
    assert.equal((await staff.request("/roles")).status, 403);
    assert.equal(
      (
        await request(rolePath, "PATCH", {
          grants: ["partner.view", "partner.view"],
        })
      ).status,
      200,
    );
    assert.deepEqual((await (await staff.request("/session")).json()).grants, ["partner.view"]);
    assert.equal(
      (
        await request("/users/" + id, "PATCH", {
          roleName: "missing",
          active: false,
        })
      ).status,
      404,
    );
    assert.equal((await staff.request("/session")).status, 200);
    assert.equal(
      (await request("/users/" + id, "PATCH", { roleName: admin.roleName })).status,
      200,
    );
    assert.deepEqual((await (await staff.request("/session")).json()).grants, [
      "administration.manage",
    ]);

    assert.equal((await request("/users/" + id, "PATCH", { active: false })).status, 200);
    const afterDeactivation = await staff.request("/session");
    assert.equal(afterDeactivation.status, 401);
    assert.equal((await signIn(username, password)).status, 401);
    assert.equal((await request("/users/" + id, "PATCH", { active: true })).status, 200);
    assert.equal((await staff.request("/session")).status, 401);
    await login(username, password);
  },
);

test("staff password grants and writes protect the built-in admin account", integration, async (t) => {
  const { db, app, prefix, signIn, login } = fixture(t);
  const password = "twelve-chars";
  const replacement = randomUUID().padEnd(1024, "a");
  const passwordHash = await hashPassword(password);
  const existingAdmin = await db.account.findUnique({ where: { username: initialAdminUsername } });
  const builtIn = existingAdmin ?? await db.account.create({
    data: { username: initialAdminUsername, passwordHash, roleName: "administrator" },
  });

  try {
    const builtInSession = existingAdmin ? undefined : await login(builtIn.username, password);
    const operator = await db.account.create({
      data: { username: `${prefix}-operator`, passwordHash, roleName: "administrator" },
    });
    const admin = await login(operator.username, password);
    assert.ok(admin.user.grants.includes(staffPasswordEditGrant));

    const role = await db.role.findUniqueOrThrow({ where: { name: "administrator" } });
    const editedRole = await admin.request("/roles/administrator", "PATCH", {
      grants: role.grants.filter(grant => grant !== staffPasswordEditGrant),
    });
    assert.equal(editedRole.status, 200);
    assert.deepEqual((await editedRole.json()).grants, resolveGrants(role.grants));

    const accountPath = `/users/${builtIn.id}`;
    for (const roleName of [builtIn.roleName, "hr"]) {
      assert.equal((await admin.request(accountPath, "PATCH", { roleName, active: !builtIn.active })).status, 409);
    }
    const deactivation = await admin.request(accountPath, "PATCH", { active: false });
    assert.equal(deactivation.status, 409);
    assert.deepEqual(await deactivation.json(), { error: "The built-in admin account cannot be deactivated." });
    assert.equal((await admin.request(`${accountPath}/password`, "PATCH", { password: replacement })).status, 409);
    assert.deepEqual(await db.account.findUniqueOrThrow({ where: { id: builtIn.id } }), builtIn);
    if (builtInSession) {
      assert.equal((await builtInSession.request("/session")).status, 200);
      assert.equal((await signIn(builtIn.username, replacement)).status, 401);

      // Model a built-in account deactivated before the protection was added.
      await db.account.update({ where: { id: builtIn.id }, data: { active: false } });
      const reactivation = await admin.request(accountPath, "PATCH", { active: true });
      assert.equal(reactivation.status, 200);
      assert.equal((await reactivation.json()).active, true);
    }

    const staff = await db.account.create({
      data: { username: `${prefix}-staff-admin`, passwordHash, roleName: "administrator" },
    });
    const activeStaff = await login(staff.username, password);
    const path = `/users/${staff.id}/password`;
    assert.equal((await app.request(`/api${path}`, { method: "PATCH" })).status, 401);

    async function customOperator(label: string, grants: string[]) {
      const username = `${prefix}-${label}`;
      const created = await admin.request("/roles", "POST", { name: username, grants });
      assert.equal(created.status, 201);
      await db.account.create({ data: { username, passwordHash, roleName: username } });
      return login(username, password);
    }

    const manageOnly = await customOperator("manage-only", ["administration.manage"]);
    const passwordOnly = await customOperator("password-only", [staffPasswordEditGrant]);
    const delegated = await customOperator("delegated", ["administration.manage", staffPasswordEditGrant]);
    for (const caller of [manageOnly, passwordOnly]) {
      assert.equal((await caller.request(path, "PATCH", { password: replacement })).status, 403);
    }
    for (const body of [{ password: "short" }, { password: "a".repeat(1025) }, { password: replacement, active: false }]) {
      const response = await delegated.request(path, "PATCH", body);
      assert.equal(response.status, 400);
      assert.ok(!(await response.text()).includes(body.password));
    }
    assert.equal((await delegated.request("/users/not-a-uuid/password", "PATCH", { password: replacement })).status, 400);
    assert.equal((await delegated.request(`/users/${randomUUID()}/password`, "PATCH", { password: replacement })).status, 404);
    assert.equal((await admin.request(`/users/${staff.id}`, "PATCH", { password: replacement })).status, 400);
    assert.equal((await activeStaff.request("/session")).status, 200);
    await login(staff.username, password);

    const updated = await delegated.request(path, "PATCH", { password: replacement });
    assert.equal(updated.status, 204);
    assert.equal(await updated.text(), "");
    assert.equal((await activeStaff.request("/session")).status, 401);
    assert.equal(await db.session.count({ where: { accountId: staff.id } }), 0);
    assert.equal((await admin.request("/session")).status, 200);
    assert.equal((await delegated.request("/session")).status, 200);
    assert.equal((await signIn(staff.username, password)).status, 401);
    await login(staff.username, replacement);
    const changed = await db.account.findUniqueOrThrow({ where: { id: staff.id } });
    assert.equal(changed.active, true);
    assert.equal(changed.roleName, "administrator");
    assert.notEqual(changed.passwordHash, passwordHash);
    assert.notEqual(changed.passwordHash, replacement);

    const revoked = await admin.request(`/roles/${delegated.user.username}`, "PATCH", { grants: ["administration.manage"] });
    assert.equal(revoked.status, 200);
    assert.equal((await delegated.request(path, "PATCH", { password })).status, 403);
    await login(staff.username, replacement);

    assert.equal((await admin.request(`/users/${staff.id}`, "PATCH", { roleName: "hr", active: false })).status, 200);
    assert.equal((await admin.request(path, "PATCH", { password })).status, 204);
    assert.equal((await signIn(staff.username, password)).status, 401);
    assert.equal((await admin.request(`/users/${staff.id}`, "PATCH", { active: true })).status, 200);
    assert.deepEqual((await login(staff.username, password)).user.grants, roleTemplates.hr);
  } finally {
    if (!existingAdmin) await db.account.delete({ where: { id: builtIn.id } });
  }
});

test("sign-in rechecks the password when a change commits before session issuance", integration, async (t) => {
  const { db, prefix, login } = fixture(t);
  const password = randomUUID();
  const replacement = randomUUID();
  const passwordHash = await hashPassword(password);
  const staff = await db.account.create({
    data: { username: `${prefix}-staff`, passwordHash, roleName: "hr" },
  });
  const operator = await db.account.create({
    data: { username: `${prefix}-operator`, passwordHash, roleName: "administrator" },
  });
  const admin = await login(operator.username, password);

  // Pause sign-in just after it verifies the old hash and before it locks the account.
  let markVerified!: () => void;
  let allowSession!: () => void;
  const verified = new Promise<void>(resolve => { markVerified = resolve; });
  const resumeSignIn = new Promise<void>(resolve => { allowSession = resolve; });
  const racingApp = createApp(new Proxy(db, {
    get(target, property, receiver) {
      if (property === "$transaction") {
        return async (work: Parameters<typeof db.$transaction>[0]) => {
          markVerified();
          await resumeSignIn;
          return db.$transaction(work);
        };
      }
      return Reflect.get(target, property, receiver);
    },
  }));
  const signIn = Promise.resolve(racingApp.request("/api/session", {
    method: "POST",
    headers: json,
    body: JSON.stringify({ username: staff.username, password }),
  }));

  try {
    await Promise.race([verified, signIn.then(response => assert.fail(`Sign-in ended early with ${response.status}`))]);
    assert.equal((await admin.request(`/users/${staff.id}/password`, "PATCH", { password: replacement })).status, 204);
  } finally {
    allowSession();
  }
  const denied = await signIn;
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get("set-cookie"), null);
  assert.equal(await db.session.count({ where: { accountId: staff.id } }), 0);
  await login(staff.username, replacement);
});

test(
  "AUTH-3 scopes HR to employee details and supports custom read-only roles",
  integration,
  async (t) => {
    const { db, prefix, login } = fixture(t);
    const password = randomUUID();
    const passwordHash = await hashPassword(password);
    async function staff(label: string, grants: readonly string[]) {
      const username = `${prefix}-${label}`;
      await db.account.create({
        data: {
          username,
          passwordHash,
          role: { create: { name: username, grants: [...grants] } },
        },
      });
      return (await login(username, password)).request;
    }
    const admin = await staff("admin", roleTemplates.administrator);
    const hr = await staff("hr", roleTemplates.hr);
    const viewer = await staff("viewer", ["employee.view", "partner.view"]);
    const ceo = await staff("ceo", ["dashboard.view"]);
    const custom = await staff("deployment-reader", ["employee.view", "partner.view", "deployment.view"]);
    const previousDashboard = await admin("/dashboard");
    assert.equal(previousDashboard.status, 200);
    const previousTotals = await previousDashboard.json();

    const fellow = await hr("/employees", "POST", {
      identifier: prefix,
      name: `${prefix} Staff`,
      status: "Active",
    });
    assert.equal(fellow.status, 201);
    const employee = await fellow.json();
    const employeePath = "/employees/" + employee.id;
    assert.equal((await hr("/employees")).status, 200);
    assert.equal((await hr(employeePath)).status, 200);
    const edited = await hr(employeePath, "PATCH", { name: "Updated Staff" });
    assert.equal(edited.status, 200);
    assert.equal((await edited.json()).name, "Updated Staff");
    assert.equal(
      (await hr(employeePath + "/status", "PATCH", { status: "Inactive" })).status,
      403,
    );

    const business = await admin("/partners", "POST", {
      name: `${prefix} Business`,
    });
    assert.equal(business.status, 201);
    const partner = await business.json();
    const tomorrow = new Date(officeDate().getTime() + millisecondsPerDay)
      .toISOString()
      .slice(0, 10);
    const booking = {
      employeeId: employee.id,
      partnerId: partner.id,
      start: tomorrow,
      end: tomorrow,
    };
    const booked = await admin("/deployments", "POST", booking);
    assert.equal(booked.status, 201);
    const deployment = await booked.json();

    for (const readOnly of [viewer, custom]) {
      assert.equal(
        (
          await readOnly("/employees", "POST", {
            identifier: `${prefix}-denied`,
            name: "Denied",
            status: "Active",
          })
        ).status,
        403,
      );
      assert.equal((await readOnly("/deployments", "POST", booking)).status, 403);
      assert.equal(
        (
          await readOnly("/deployments/" + deployment.id, "PATCH", {
            notes: "Denied",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await readOnly("/deployments/" + deployment.id + "/complete", "POST", {
            completedOn: tomorrow,
          })
        ).status,
        403,
      );
      assert.equal((await readOnly("/dashboard")).status, 403);
    }
    assert.equal((await viewer("/deployments")).status, 403);
    assert.equal((await custom("/deployments/" + deployment.id)).status, 200);
    for (const path of [
      "/partners",
      "/deployments",
      "/dashboard",
      "/settings/reminders",
      "/users",
    ]) {
      assert.equal((await hr(path)).status, 403);
    }

    const dashboard = await ceo("/dashboard");
    assert.equal(dashboard.status, 200);
    const totals = await dashboard.json();
    assert.equal(totals.activeEmployees, previousTotals.activeEmployees + 1);
    assert.equal(totals.activePartners, previousTotals.activePartners + 1);
    assert.equal(totals.activeDeployments, previousTotals.activeDeployments);
    assert.equal(totals.unassignedEmployees, previousTotals.unassignedEmployees + 1);
    assert.deepEqual(Object.keys(totals).sort(), [
      "activeDeployments",
      "activeEmployees",
      "activePartners",
      "asOf",
      "checkedAt",
      "expired",
      "expiring",
      "unassignedEmployees",
    ]);
    assert.deepEqual(await (await admin("/dashboard")).json(), totals);
    for (const path of [
      "/employees/" + employee.id,
      "/partners/" + partner.id + "/deployments",
      "/deployments/" + deployment.id,
      "/reminders?kind=expiring",
    ]) {
      assert.equal((await ceo(path)).status, 403);
    }
    assert.equal(
      (
        await custom("/roles/" + prefix + "-deployment-reader", "PATCH", {
          grants: ["administration.manage"],
        })
      ).status,
      403,
    );
  },
);
