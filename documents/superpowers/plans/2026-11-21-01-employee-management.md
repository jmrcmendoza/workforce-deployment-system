# Employee management implementation plan

**Goal** HR can register an employee, find the record later, change employment status and review partner assignments. An employee record and an application login have separate identifiers.  
**Architecture** Keep the employee UUID stable across identifier edits. Retain the existing name, optional email/phone and string identifier. Additional fields need agreed inputs. Browser status and history controls must reflect separate grants.  
**Stack** TypeScript, Hono, Zod, Prisma/PostgreSQL, React/Vite and Node's test runner.  
**Design** [2026-11-21-01-employee-management-design.md](../specs/2026-11-21-01-employee-management-design.md)  
**Dependency** Day 1 sessions and the existing employee schema. The history read can ship against the existing Deployment table before deployment entry screens.

Work through the checkboxes in order. All commands start at the repository root. Use the development workspace and a disposable PostgreSQL test database for database fixtures. Several modules touch the same app router, shared types and migrations. Integrate those edits against the current checkout.

## Requirements and tasks

| Design ID | Implement and verify |
|---|---|
| EMP-1 | Task 1 · Register and find a named employee |
| EMP-2 | Task 2 · Change employment status without losing history |
| EMP-3 | Task 3 · Deliver the employee register through the browser |

## File map

| Action at review | File | Responsibility |
|---|---|---|
| Extend or verify | `apps/api/src/employees.ts` | Register and find a named employee; Change employment status without losing history |
| Extend or verify | `apps/api/src/app.ts` | Register and find a named employee; Change employment status without losing history |
| Extend or verify | `packages/shared/index.ts` | Register and find a named employee; Deliver the employee register through the browser |
| Extend or verify | `apps/api/prisma/schema.prisma` | Change employment status without losing history |
| Proposed new path | `apps/web/src/Employees.tsx` | Deliver the employee register through the browser |
| Proposed new path | `apps/web/src/App.tsx` | Deliver the employee register through the browser |
| Proposed new path | `apps/api/tests/employees.test.ts` | Executable API and database regression checks |

## Task 0 · Verify the starting point

- [x] Inspect the existing implementations and current worktree before choosing which files to create.

```sh
git status --short
rg -n "listEmployees|assignmentHistory|updateEmployee|employee.manage" apps/api/src packages/shared
rg --files apps/api apps/web packages/shared
```

Expected at design review: Employee, fields, listEmployees, updateEmployee, assignmentHistory and createApp already implement the register in the API. The initial migration includes the employee eligibility trigger. The shared Employee and Assignment shapes already exist. Where a proposed page or test already exists, extend the existing entry point.

- [ ] Confirm the local test connection and install workspace dependencies if needed. Use the repository's Node and pnpm versions. Generate the Prisma client and apply the current migrations to the disposable database with `pnpm generate` and `pnpm migrate`. Export DATABASE_URL for that database in the shell so the Prisma CLI and Node test process use the same connection. Use isolated fixture rows per case and release the Prisma connection during teardown.

## Task 1 · Register and find a named employee (EMP-1)

**Files** `apps/api/src/employees.ts`, `apps/api/src/app.ts`, `packages/shared/index.ts`. Test in `apps/api/tests/employees.test.ts`.  
**Interface** POST /api/employees with identifier, name, status and optional email/phone returns 201. GET /api/employees?q=0017&status=Active returns a JSON array.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `EMP-1`. Create 0017, search by surname and by ID, attempt the duplicate, then assert that only one row exists. Search literal % and _ separately. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [x] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="EMP-1" tests/employees.test.ts
```

- [x] **Implement the slice.** Exercise the existing Zod parsers, search escaping, business-ID constraint and error mapping through createApp. Preserve the string identifier from form input to database.
- [x] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. 201, then 409 on duplicate. Searching 0017 returns a row whose identifier is exactly "0017".

## Task 2 · Change employment status without losing history (EMP-2)

**Files** `apps/api/src/employees.ts`, `apps/api/src/app.ts`, `apps/api/prisma/schema.prisma`. Test in `apps/api/tests/employees.test.ts`.  
**Interface** PATCH /api/employees/:id/status accepts {status}. GET /api/employees/:id/deployments returns Assignment[].

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `EMP-2`. Seed an uncompleted future placement. Attempt deactivation and check the employee remains Active. Use a second employee with only a completed placement to verify deactivation, reactivation and history retention. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [x] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="EMP-2" tests/employees.test.ts
```

- [x] **Implement the slice.** Verify updateEmployee takes the employee lock used by the deployment trigger. Exercise manage permission on both the dedicated status route and ordinary PATCH. Keep the history route gated by employee.view and deployment.view.
- [x] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. 409 for unresolved bookings; 403 for edit-only status changes; successful reactivation preserves links.

## Browser entry point for Task 3

The inspected web workspace contained a package manifest. If the entry point is still absent, add `apps/web/index.html`, `apps/web/src/main.tsx`, `apps/web/tsconfig.json` and `apps/web/vite.config.ts`. Mount React, load the stylesheet and configure the development proxy for `/api` to the API listening address in `apps/api/src/server.ts`. The app shell should submit credentials to POST /api/session, read the current user after reload and clear the session on logout. Reuse any files added by the ongoing Module 1 work.

## Task 3 · Deliver the employee register through the browser (EMP-3)

**Files** `apps/web/src/Employees.tsx`, `apps/web/src/App.tsx`, `packages/shared/index.ts`. Test in `apps/api/tests/employees.test.ts`.  
**Interface** Signed-in staff can search, open details, submit changes and see the returned record or validation error.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `EMP-3`. As HR register 0017, edit the phone, filter Inactive and inspect history. Repeat with employee.view alone and navigate directly to the edit screen. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [x] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="EMP-3" tests/employees.test.ts
```

- [x] **Implement the slice.** Bind inputs to the established DTOs and cookie-backed API. Preserve data on failure. Expose history only with the extra read grant. Wire the page into the existing shell or establish its entry point if absent.
- [x] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. The saved record survives refresh; the restricted account can read the register and cannot change it.

## Task 4 · Integration and self-review

- [x] Use these assertion examples inside the relevant tests. Bind the variables to actual responses or fixture reads.

```ts
assert.equal(created.status, 201)
assert.equal((await created.json()).identifier, "0017")
assert.equal(duplicate.status, 409)
```

- [x] Run the module suite and both builds. Each command should exit successfully, and all three requirement groups should execute.

```sh
pnpm --filter @wdms/api exec node --test tests/employees.test.ts
pnpm build
pnpm test
```

- [ ] Run `pnpm dev` and walk through the staff workflow in the design with an authorized account and a restricted account. Check loading, empty and denied states at the normal navigation entry point.
- [x] Record observed results for EMP-1 through EMP-3, including any decision that differs from the draft. Tests and implementation remain pending until verified on the execution branch.

## Execution results · November 21, 2026

| Requirement | Observed result |
|---|---|
| EMP-1 | The API returned 201 for `0017` and 409 for a duplicate. The database retained one row. Name, identifier and literal wildcard searches passed. |
| EMP-2 | The API denied both status-write paths to an edit-only account. A future booking blocked deactivation. A regression test exposed a second case where the recorded final occupied day was today. The guard now includes that day. Completed links survived identifier edits, deactivation and reactivation. |
| EMP-3 | The compiled React app exercised HR sign-in, creation, phone edits, reload, status filtering, history and duplicate validation with form values preserved. An employee-only viewer could open a profile. Direct edit navigation showed access denied and the profile made no history request. |

Prisma client generation, the API type check, the Vite production build and all three Node test groups passed. The database checks used the actual migration SQL, Prisma client and PostgreSQL protocol against disposable PGlite. The interface walkthrough used jsdom with requests routed to Hono. Identifier uniqueness retains PostgreSQL's existing case-sensitive comparison.

Follow-up verification passed four API/database tests and two draft-recovery tests. The completion-date migration rejected attempts to reopen or extend an inactive employee’s placement and allowed a shorter occupied period. The compiled UI walkthrough verified that the same account could recover and resubmit a draft, that an edit preserved a concurrent change to an untouched field, and that a different account received a blank form. Both builds passed.

The two open checkboxes cover verification against a standalone PostgreSQL service and a live browser over HTTP. Docker was unavailable and the development server could not run in this environment.

[Design contract](../specs/2026-11-21-01-employee-management-design.md) · [MVP delivery plan](../../mvp-plan.md)
