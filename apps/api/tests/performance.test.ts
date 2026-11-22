import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import type { Database } from "../src/db.ts";

const account = { id: "test-account", username: "fixture", active: true, role: { grants: [] } };
const db = {
  session: { findUnique: async () => ({ account, expiresAt: new Date(Date.now() + 60_000) }) },
} as unknown as Database;

test("PERF-1 protects timing behind opt-in and reports only fixed request phases", async () => {
  const options = { headers: { cookie: "wdms_session=fixture" } };
  const standard = await createApp(db).request("/api/session", options);
  assert.equal(standard.status, 200);
  assert.equal(standard.headers.get("Server-Timing"), null);

  const app = createApp(db, undefined, { performanceTiming: true });
  const response = await app.request("/api/session", options);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const metrics = response.headers.get("Server-Timing") ?? "";
  for (const phase of ["auth", "handler", "total"]) assert.match(metrics, new RegExp(`${phase};dur=\\d+`));
  assert.doesNotMatch(metrics, /fixture|test-account|wdms_session/);

  const denied = await app.request("/api/session");
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("Server-Timing") ?? "", /auth;dur=\d+/);
  assert.doesNotMatch(denied.headers.get("Server-Timing") ?? "", /handler;dur=/);
});
