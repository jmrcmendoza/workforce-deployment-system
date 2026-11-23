import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import { endTime, startTime, timing } from "hono/timing";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import { deploymentLinkGrants, receivableReadGrants, reminderReadGrants, staffPasswordEditGrant, type Grant, type SessionUser } from "@wdms/shared";
import type { Database } from "./db.ts";
import { assignmentHistory, changes, fields, filters, listEmployees, statusChange, updateEmployee } from "./employees.ts";
import { partnerFields, partnerChanges, updatePartner, partnerRoster } from "./partners.ts";
import { booking, editBooking, completion, deploymentFilters, listDeployments, createDeployment, changeDeployment, serializeDeployment } from "./deployments.ts";
import { currentUser, signIn, signOut } from "./session.ts";
import { getReminderSettings, listReminders, reminderQuery, reminderSettings, systemClock, updateReminderSettings, type Clock } from "./expiration.ts";
import { accountChanges, accountPasswordChange, accountUsername, createAccount, listAccounts, listRoles, newAccount, newRole, roleChanges, updateAccount, updateAccountPassword, updateRole } from "./roles.ts";
import { readDashboard } from "./dashboard.ts";
import {
  adjustmentInput, correctionInput, createReceivableInput, draftVersion, editReceivable, editReceivableInput,
  listReceivables, partnerReceivableSummary, paymentInput, readReceivable, receivableFilters,
  receivableId, receivableRequestKey, writeReceivable,
} from "./receivables.ts";

async function jsonBody(c: Context) {
  if (c.req.header("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new HTTPException(415, { message: "Send a JSON request." });
  }
  try { return await c.req.json(); }
  catch { throw new HTTPException(400, { message: "Invalid JSON." }); }
}
function requireGrant(user: SessionUser, grant: Grant) {
  if (!user.grants.includes(grant)) throw new HTTPException(403, { message: "Your account does not have permission for this action." });
}
function requireReceivables(user: SessionUser) {
  for (const grant of receivableReadGrants) requireGrant(user, grant);
}
const uuid = z.string().uuid();
type AppEnv = { Variables: { user: SessionUser } };
const administrationOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
  requireGrant(c.get("user"), "administration.manage");
  await next();
};

export function createApp(db: Database, clock: Clock = systemClock, { performanceTiming = false } = {}) {
  const app = new Hono<AppEnv>().basePath("/api");
  if (performanceTiming) app.use("*", timing());
  app.use("*", async (c, next) => { c.header("Cache-Control", "no-store"); await next(); });
  app.use("*", bodyLimit({ maxSize: 16_384, onError: c => c.json({ error: "Request is too large." }, 413) }));
  app.post("/session", async c => {
    const input = z.object({ username: accountUsername, password: z.string().min(1).max(1024) }).parse(await jsonBody(c));
    return c.json(await signIn(c, db, input.username, input.password));
  });
  app.use("*", async (c, next) => {
    if (performanceTiming) startTime(c, "auth");
    try { c.set("user", await currentUser(c, db)); }
    finally { if (performanceTiming) endTime(c, "auth"); }
    if (performanceTiming) startTime(c, "handler");
    await next();
  });
  app.get("/session", c => c.json(c.get("user")));
  app.delete("/session", async c => { await signOut(c, db); return c.body(null, 204); });
  app.use("/roles/*", administrationOnly);
  app.use("/users/*", administrationOnly);
  app.get("/roles", async c => c.json(await listRoles(db)));
  app.post("/roles", async c => c.json(await db.role.create({ data: newRole.parse(await jsonBody(c)) }), 201));
  app.patch("/roles/:name", async c => {
    const data = roleChanges.parse(await jsonBody(c));
    return c.json(await updateRole(db, c.req.param("name"), data));
  });
  app.get("/users", async c => c.json(await listAccounts(db)));
  app.post("/users", async c => c.json(await createAccount(db, newAccount.parse(await jsonBody(c))), 201));
  app.patch("/users/:id", async c => {
    const id = uuid.parse(c.req.param("id"));
    return c.json(await updateAccount(db, id, accountChanges.parse(await jsonBody(c))));
  });
  app.patch("/users/:id/password", async c => {
    requireGrant(c.get("user"), staffPasswordEditGrant);
    const id = uuid.parse(c.req.param("id"));
    const { password } = accountPasswordChange.parse(await jsonBody(c));
    await updateAccountPassword(db, id, password);
    return c.body(null, 204);
  });
  app.get("/dashboard", async c => {
    requireGrant(c.get("user"), "dashboard.view");
    return c.json(await readDashboard(db, clock));
  });
  app.get("/reminders", async c => {
    for (const grant of reminderReadGrants) requireGrant(c.get("user"), grant);
    const query = reminderQuery.parse(c.req.query());
    return c.json(await listReminders(db, query, clock));
  });
  app.get("/settings/reminders", async c => {
    requireGrant(c.get("user"), "monitoring.manage");
    return c.json(await getReminderSettings(db));
  });
  app.patch("/settings/reminders", async c => {
    requireGrant(c.get("user"), "monitoring.manage");
    const settings = reminderSettings.parse(await jsonBody(c));
    return c.json(await updateReminderSettings(db, settings, clock));
  });
  app.get("/employees", async c => {
    requireGrant(c.get("user"), "employee.view");
    return c.json(await listEmployees(db, filters.parse(c.req.query())));
  });
  app.get("/employees/:id", async c => {
    requireGrant(c.get("user"), "employee.view");
    return c.json(await db.employee.findUniqueOrThrow({ where: { id: uuid.parse(c.req.param("id")) } }));
  });
  app.get("/employees/:id/deployments", async c => {
    requireGrant(c.get("user"), "employee.view");
    requireGrant(c.get("user"), "deployment.view");
    requireGrant(c.get("user"), "partner.view");
    return c.json(await assignmentHistory(db, uuid.parse(c.req.param("id"))));
  });
  app.post("/employees", async c => {
    const user = c.get("user");
    requireGrant(user, "employee.create");
    const data = fields.parse(await jsonBody(c));
    if (data.status === "Inactive") requireGrant(user, "employee.manage");
    return c.json(await db.employee.create({ data }), 201);
  });
  app.patch("/employees/:id", async c => {
    const user = c.get("user");
    requireGrant(user, "employee.edit");
    const data = changes.parse(await jsonBody(c));
    if (data.status) requireGrant(user, "employee.manage");
    return c.json(await updateEmployee(db, uuid.parse(c.req.param("id")), data));
  });
  app.patch("/employees/:id/status", async c => {
    requireGrant(c.get("user"), "employee.manage");
    return c.json(await updateEmployee(db, uuid.parse(c.req.param("id")), statusChange.parse(await jsonBody(c))));
  });
  app.get("/partners", async c => {
    requireGrant(c.get("user"), "partner.view");
    const { q, status } = filters.parse(c.req.query());
    const term = q.replace(/[\\%_]/g, "\\$&");
    return c.json(await db.partner.findMany({
      where: { status, ...(q && { name: { contains: term, mode: "insensitive" } }) },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }));
  });
  app.post("/partners", async c => {
    const user = c.get("user");
    requireGrant(user, "partner.create");
    const data = partnerFields.parse(await jsonBody(c));
    if (data.status === "Inactive") requireGrant(user, "partner.manage");
    return c.json(await db.partner.create({ data }), 201);
  });
  app.get("/partners/:id", async c => {
    requireGrant(c.get("user"), "partner.view");
    return c.json(await db.partner.findUniqueOrThrow({ where: { id: uuid.parse(c.req.param("id")) } }));
  });
  app.patch("/partners/:id", async c => {
    const user = c.get("user");
    requireGrant(user, "partner.edit");
    const data = partnerChanges.parse(await jsonBody(c));
    if (data.status) requireGrant(user, "partner.manage");
    return c.json(await updatePartner(db, uuid.parse(c.req.param("id")), data));
  });
  app.patch("/partners/:id/status", async c => {
    requireGrant(c.get("user"), "partner.manage");
    return c.json(await updatePartner(db, uuid.parse(c.req.param("id")), statusChange.parse(await jsonBody(c))));
  });
  app.get("/partners/:id/deployments", async c => {
    const user = c.get("user");
    for (const grant of ["partner.view", "employee.view", "deployment.view"] as const) {
      requireGrant(user, grant);
    }
    const query = z.object({ status: z.enum(["Upcoming", "Active", "Completed", "Expired"]).optional() }).strict().parse(c.req.query());
    const id = uuid.parse(c.req.param("id"));
    if (query.status === "Active") return c.json(await partnerRoster(db, id));
    await db.partner.findUniqueOrThrow({ where: { id } });
    return c.json(await listDeployments(db, { partnerId: id, status: query.status }));
  });
  app.get("/partners/:id/receivables/summary", async c => {
    requireReceivables(c.get("user"));
    return c.json(await partnerReceivableSummary(db, receivableId.parse(c.req.param("id")), clock));
  });
  app.use("/receivables/*", async (c, next) => {
    requireReceivables(c.get("user"));
    await next();
  });
  app.get("/receivables", async c => c.json(await listReceivables(db, receivableFilters.parse(c.req.query()), clock)));
  app.get("/receivables/:id", async c => c.json(await readReceivable(db, receivableId.parse(c.req.param("id")), clock)));
  app.post("/receivables", async c => {
    const user = c.get("user");
    requireGrant(user, "receivable.create");
    const key = receivableRequestKey.parse(c.req.header("Idempotency-Key"));
    const input = createReceivableInput.parse(await jsonBody(c));
    return c.json(await writeReceivable(db, user.accountId, key, { kind: "create", input }, clock), 201);
  });
  app.patch("/receivables/:id", async c => {
    const user = c.get("user");
    requireGrant(user, "receivable.edit");
    const id = receivableId.parse(c.req.param("id"));
    const input = editReceivableInput.parse(await jsonBody(c));
    return c.json(await editReceivable(db, id, user.accountId, input, clock));
  });
  for (const kind of ["post", "discard"] as const) {
    app.post(`/receivables/:id/${kind}`, async c => {
      const user = c.get("user");
      requireGrant(user, kind === "post" ? "receivable.post" : "receivable.edit");
      const key = receivableRequestKey.parse(c.req.header("Idempotency-Key"));
      const id = receivableId.parse(c.req.param("id"));
      const input = draftVersion.parse(await jsonBody(c));
      return c.json(await writeReceivable(db, user.accountId, key, { kind, id, input }, clock));
    });
  }
  app.post("/receivables/:id/payments", async c => {
    const user = c.get("user");
    requireGrant(user, "receivable.payment.record");
    const key = receivableRequestKey.parse(c.req.header("Idempotency-Key"));
    const id = receivableId.parse(c.req.param("id"));
    const input = paymentInput.parse(await jsonBody(c));
    return c.json(await writeReceivable(db, user.accountId, key, { kind: "payment", id, input }, clock), 201);
  });
  app.post("/receivables/:id/payments/:paymentId/reverse", async c => {
    const user = c.get("user");
    requireGrant(user, "receivable.correct");
    const key = receivableRequestKey.parse(c.req.header("Idempotency-Key"));
    const id = receivableId.parse(c.req.param("id"));
    const paymentId = receivableId.parse(c.req.param("paymentId"));
    const input = correctionInput.parse(await jsonBody(c));
    return c.json(await writeReceivable(db, user.accountId, key, { kind: "reverse", id, paymentId, input }, clock));
  });
  app.post("/receivables/:id/adjustments", async c => {
    const user = c.get("user");
    requireGrant(user, "receivable.correct");
    const key = receivableRequestKey.parse(c.req.header("Idempotency-Key"));
    const id = receivableId.parse(c.req.param("id"));
    const input = adjustmentInput.parse(await jsonBody(c));
    return c.json(await writeReceivable(db, user.accountId, key, { kind: "adjust", id, input }, clock), 201);
  });
  app.post("/receivables/:id/void", async c => {
    const user = c.get("user");
    requireGrant(user, "receivable.correct");
    const key = receivableRequestKey.parse(c.req.header("Idempotency-Key"));
    const id = receivableId.parse(c.req.param("id"));
    const input = correctionInput.parse(await jsonBody(c));
    return c.json(await writeReceivable(db, user.accountId, key, { kind: "void", id, input }, clock));
  });
  function deploymentAccess(user: SessionUser, action: Grant) {
    for (const grant of [action, ...deploymentLinkGrants]) requireGrant(user, grant);
  }
  app.get("/deployments", async c => {
    deploymentAccess(c.get("user"), "deployment.view");
    return c.json(await listDeployments(db, deploymentFilters.parse(c.req.query())));
  });
  app.get("/deployments/:id", async c => {
    deploymentAccess(c.get("user"), "deployment.view");
    return c.json(serializeDeployment(await db.deployment.findUniqueOrThrow({ where: { id: uuid.parse(c.req.param("id")) }, include: { employee: true, partner: true } })));
  });
  app.post("/deployments", async c => {
    deploymentAccess(c.get("user"), "deployment.create");
    return c.json(await createDeployment(db, booking.parse(await jsonBody(c)), clock), 201);
  });
  app.patch("/deployments/:id", async c => {
    deploymentAccess(c.get("user"), "deployment.edit");
    return c.json(await changeDeployment(db, uuid.parse(c.req.param("id")), editBooking.parse(await jsonBody(c)), clock));
  });
  app.post("/deployments/:id/complete", async c => {
    deploymentAccess(c.get("user"), "deployment.manage");
    return c.json(await changeDeployment(db, uuid.parse(c.req.param("id")), completion.parse(await jsonBody(c)), clock));
  });
  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    if (err instanceof z.ZodError) {
      const issue = err.issues[0];
      const fieldErrors = Object.fromEntries(err.issues.filter(issue => issue.path.length === 1).map(issue => [issue.path[0], issue.message]));
      return c.json({
        error: [issue.path.join("."), issue.message].filter(Boolean).join(" — "),
        ...(Object.keys(fieldErrors).length && { fieldErrors }),
      }, 400);
    }
    // PostgreSQL exclusion violations can be wrapped by Prisma's driver adapter.
    const detail = String(err) + JSON.stringify((err as { meta?: unknown }).meta ?? {});
    if (detail.includes("23P01") || detail.includes("deployment_employee_period_exclusion")) return c.json({ error: "This employee already has a deployment during those dates.", code: "deployment_overlap" }, 409);
    if (detail.includes("Inactive employees cannot be booked") || detail.includes("Inactive partners cannot be booked")) return c.json({ error: "Choose an active employee and partner." }, 409);
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      const resource = c.req.path.split("/")[2];
      if (err.code === "P2002") {
        const field = resource === "roles" ? "role name" : resource === "users" ? "username" : "employee identifier";
        const error = `This ${field} is already in use.`;
        return c.json({ error, ...(resource === "employees" && { fieldErrors: { identifier: error } }) }, 409);
      }
      if (err.code === "P2003" && resource === "users") return c.json({ error: "Role not found." }, 404);
      if (err.code === "P2025") {
        const label = { deployments: "Deployment", partners: "Partner", roles: "Role", users: "Account" }[resource] ?? "Employee";
        return c.json({ error: `${label} not found.` }, 404);
      }
    }
    if (routePath(c) === "/api/users/:id/password") console.error("Staff password change failed.");
    else console.error(err);
    return c.json({ error: "The request could not be completed." }, 500);
  });
  return app;
}
