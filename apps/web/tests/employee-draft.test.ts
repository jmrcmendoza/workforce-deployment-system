import assert from "node:assert/strict";
import { test } from "node:test";
import { employeeGrants, type SessionUser } from "@wdms/shared";
import { authorizedDraft, type EmployeeDraft } from "../src/employeeDraft.ts";

const hr: SessionUser = { accountId: "staff-1", username: "office", grants: [...employeeGrants] };
const draft: EmployeeDraft = {
  accountId: hr.accountId,
  action: "create",
  fields: { identifier: "0017", name: "Alex Cruz", status: "Inactive" },
};

test("EMP-3 restores the submitting account's draft and checks its current grants", () => {
  assert.deepEqual(authorizedDraft(draft, hr), draft);
  assert.equal(authorizedDraft(draft, { ...hr, accountId: "replacement-account" }), undefined);
  assert.equal(authorizedDraft(draft, { ...hr, grants: ["employee.view"] }), undefined);
  assert.deepEqual(authorizedDraft(draft, { ...hr, grants: ["employee.create"] })?.fields,
    { identifier: "0017", name: "Alex Cruz" });
});

test("EMP-3 restores profile edits and status choices only with both required grants", () => {
  for (const [action, grant] of [["edit", "employee.edit"], ["status", "employee.manage"]] as const) {
    const pending = { ...draft, action, employeeId: "employee-1" };
    assert.equal(authorizedDraft(pending, { ...hr, grants: ["employee.view"] }), undefined);
    assert.equal(authorizedDraft(pending, { ...hr, grants: [grant] }), undefined);
    assert.deepEqual(authorizedDraft(pending, { ...hr, grants: ["employee.view", grant] }), pending);
  }
});
