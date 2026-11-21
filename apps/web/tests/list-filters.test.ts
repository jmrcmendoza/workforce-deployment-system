import assert from "node:assert/strict";
import { test } from "node:test";
import { deploymentRules, filterParams, parseFilters, registerRules, reminderRules } from "../src/listFilters.ts";
import { formatDay, officeDay, previousDay } from "../src/officeDates.ts";

test("UI-02 register URLs keep leading-zero search and restore only supported filters", () => {
  const parsed = parseFilters("?q=%20007%20&status=Active&unrelated=1", registerRules);
  assert.deepEqual(parsed, { values: { q: "007", status: "Active" }, invalid: false });
  assert.equal(filterParams(registerRules, parsed.values).toString(), "q=007&status=Active");
  assert.deepEqual(parseFilters("?q=007&q=008&status=Upcoming", registerRules), { values: { q: "007" }, invalid: true });
});

test("UI-02 deployment URLs accept one-sided occupied bounds and reject invalid dates and IDs", () => {
  assert.deepEqual(parseFilters("?from=2028-02-29&partnerId=bad", deploymentRules), { values: { from: "2028-02-29" }, invalid: true });
  assert.deepEqual(parseFilters("?from=2027-02-29&to=2027-03-01", deploymentRules), { values: { to: "2027-03-01" }, invalid: true });
  assert.deepEqual(parseFilters("?status=Completed&from=2027-03-01&to=2027-02-28", deploymentRules), { values: { status: "Completed" }, invalid: true });
});

test("UI-02 queue selection is independent of the query and partner chips", () => {
  assert.deepEqual(parseFilters("?kind=expired&q=007", reminderRules).values, { kind: "expired", q: "007" });
  assert.equal(filterParams(reminderRules, { kind: "expired", q: "", partnerId: "" }).toString(), "kind=expired");
});

test("UI-04 office dates follow Manila midnight and preserve date-only display", () => {
  assert.equal(officeDay(new Date("2026-11-21T15:59:59Z")), "2026-11-21");
  assert.equal(officeDay(new Date("2026-11-21T16:00:00Z")), "2026-11-22");
  assert.equal(previousDay("2027-01-01"), "2026-12-31");
  assert.equal(formatDay("2026-11-21"), "21 Nov 2026");
});
