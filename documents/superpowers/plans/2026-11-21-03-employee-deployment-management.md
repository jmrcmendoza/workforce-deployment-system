# Employee deployment management implementation plan

**Goal** A deployment links one employee to one partner over a dated period. Staff can book a placement, update or extend it, and inspect current and historical assignments from either register.  
**Architecture** Use one classifier with an injectable office date. Occupancy is inclusive from start through completedOn or end. Every creation and extension is checked by PostgreSQL, including concurrent requests. Transfers create a separate row.  
**Stack** TypeScript, Hono, Zod, Prisma/PostgreSQL, React/Vite and Node's test runner.  
**Design** [2026-11-21-03-employee-deployment-management-design.md](../specs/2026-11-21-03-employee-deployment-management-design.md)  
**Dependency** Employee and partner records, active-state checks and deployment grants. Publish the office-date and status functions for monitoring, rosters and dashboard.

Work through the checkboxes in order. All commands start at the repository root. Use the development workspace and a disposable PostgreSQL test database for database fixtures. Several modules touch the same app router, shared types and migrations. Integrate those edits against the current checkout.

## Requirements and tasks

| Design ID | Implement and verify |
|---|---|
| DEP-1 | Task 1 · Classify and persist occupied periods |
| DEP-2 | Task 2 · Create, renew and complete through the protected API |
| DEP-3 | Task 3 · Expose both histories and the deployment form |

## File map

| Action at review | File | Responsibility |
|---|---|---|
| Proposed new path | `apps/api/src/deployments.ts` | Classify and persist occupied periods; Create, renew and complete through the protected API |
| Extend or verify | `apps/api/src/employees.ts` | Classify and persist occupied periods; Expose both histories and the deployment form |
| Extend or verify | `apps/api/prisma/schema.prisma` | Classify and persist occupied periods; Create, renew and complete through the protected API |
| Proposed new path | `apps/api/prisma/migrations/<new>/migration.sql` | Classify and persist occupied periods |
| Extend or verify | `apps/api/src/app.ts` | Create, renew and complete through the protected API; Expose both histories and the deployment form |
| Extend or verify | `packages/shared/index.ts` | Create, renew and complete through the protected API |
| Proposed new path | `apps/api/src/partners.ts` | Expose both histories and the deployment form |
| Proposed new path | `apps/web/src/Deployments.tsx` | Expose both histories and the deployment form |
| Proposed new path | `apps/web/src/App.tsx` | Expose both histories and the deployment form |
| Proposed new path | `apps/api/tests/deployments.test.ts` | Executable API and database regression checks |

## Task 0 · Verify the starting point

- [x] Inspect the existing implementations and current worktree before choosing which files to create.

```sh
git status --short
rg -n "model Deployment|completedOn|officeDate|deployment_employee_eligibility" apps/api
rg --files apps/api apps/web packages/shared
```

Expected at design review: Deployment has date-only start/end/completedOn, foreign keys and employee eligibility checks. assignmentHistory already derives four statuses using Asia/Manila. The initial migration checks date order and completion bounds. It contains no employee date-range exclusion constraint. Where a proposed page or test already exists, extend the existing entry point.

- [ ] Confirm the local test connection and install workspace dependencies if needed. Use the repository's Node and pnpm versions. Generate the Prisma client and apply the current migrations to the disposable database with `pnpm generate` and `pnpm migrate`. Export DATABASE_URL for that database in the shell so the Prisma CLI and Node test process use the same connection. Use isolated fixture rows per case and release the Prisma connection during teardown.

## Task 1 · Classify and persist occupied periods (DEP-1)

**Files** `apps/api/src/deployments.ts`, `apps/api/src/employees.ts`, `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<new>/migration.sql`. Test in `apps/api/tests/deployments.test.ts`.  
**Interface** Deployment dates cross the API as YYYY-MM-DD. Status is Upcoming, Active, Completed or Expired. Expiring is a flag.

- [ ] **Write the regression case.** In the Node test suite, prefix the case name with `DEP-1`. Fix today at January 16. Test end on January 15 vs January 16, completedOn January 15, and a January 17 start. Seed historical overlap and exercise migration preflight. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="DEP-1" tests/deployments.test.ts
```

- [ ] **Implement the slice.** Extract the existing office-date and classification logic for use by histories and queries. Preflight existing ranges. Add a forward PostgreSQL migration with btree_gist and an employee-scoped exclusion on inclusive daterange(start, coalesce(completedOn,end)). Surface conflicts for review before applying it.
- [ ] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. Four statuses match the fixture. Adjacent ranges are accepted. Overlapping dates for one employee are rejected. Existing records retain their planned end.

## Task 2 · Create, renew and complete through the protected API (DEP-2)

**Files** `apps/api/src/deployments.ts`, `apps/api/src/app.ts`, `apps/api/prisma/schema.prisma`, `packages/shared/index.ts`. Test in `apps/api/tests/deployments.test.ts`.  
**Interface** POST /api/deployments accepts employeeId, partnerId, start, end and optional notes. PATCH /:id edits dates or notes. POST /:id/complete accepts completedOn.

- [ ] **Write the regression case.** In the Node test suite, prefix the case name with `DEP-2`. Issue concurrent overlapping requests for the same employee at different partners; extend a booking into a future placement; complete early and allocate the following day. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="DEP-2" tests/deployments.test.ts
```

- [ ] **Implement the slice.** Use one transaction for eligibility and writes. Preserve references and map range conflicts to 409. Validate actual final day is within the planned period and before today. Preserve the first valid completion on identical retries. Add optional notes with a forward migration.
- [ ] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. One concurrent create returns 201 and the other 409. Failed extensions preserve dates. Completed history retains both end dates.

## Task 3 · Expose both histories and the deployment form (DEP-3)

**Files** `apps/api/src/app.ts`, `apps/api/src/employees.ts`, `apps/api/src/partners.ts`, `apps/web/src/Deployments.tsx`, `apps/web/src/App.tsx`. Test in `apps/api/tests/deployments.test.ts`.  
**Interface** GET /api/deployments accepts employeeId, partnerId, status and date filters. Employee and partner profiles read the same placement.

- [ ] **Write the regression case.** In the Node test suite, prefix the case name with `DEP-3`. Book a single day in the UI, verify both histories, then submit an overlap and attempt the same create as a Viewer. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="DEP-3" tests/deployments.test.ts
```

- [ ] **Implement the slice.** Use shared date-only contracts, filter eligible master records, keep submitted values on conflict and reload the saved deployment into both profiles. Apply grant checks to linked identities.
- [ ] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. The two profiles agree on dates/status; a rejected booking leaves history intact and Viewer writes return 403.

## Task 4 · Integration and self-review

- [ ] Use these assertion examples inside the relevant tests. Bind the variables to actual responses or fixture reads.

```ts
assert.deepEqual(responses.map(r => r.status).sort(), [201, 409])
assert.equal(await db.deployment.count({where: {employeeId}}), 1)
```

- [ ] Run the module suite and both builds. Each command should exit successfully, and all three requirement groups should execute.

```sh
pnpm --filter @wdms/api exec node --test tests/deployments.test.ts
pnpm build
pnpm test
```

- [ ] Run `pnpm dev` and walk through the staff workflow in the design with an authorized account and a restricted account. Check loading, empty and denied states at the normal navigation entry point.
- [ ] Record observed results for DEP-1 through DEP-3, including any decision that differs from the draft. Tests and implementation remain pending until verified on the execution branch.

[Design contract](../specs/2026-11-21-03-employee-deployment-management-design.md) · [MVP delivery plan](../../mvp-plan.md)

## Execution record · 2026-11-21

Initial implementation is present; database and browser acceptance remain pending.

- DEP-1: Reused `deployment-dates.ts` rather than moving the existing shared classifier. The fixed January 16 regression passes. Added a transactional migration with an exclusive table lock, overlap preflight reporting conflicting IDs, inclusive employee exclusion constraint, and optional notes. Migration application and historical-overlap preflight execution have not been verified.
- DEP-2: Added protected list/detail/create/edit/complete routes, deployment write grants, immutable references, strict date validation, completion retries, transaction locks and conflict responses. Added database regression coverage for concurrent creates, adjacent bookings, failed extensions and early completion. This test is skipped without DATABASE_URL and has not executed against PostgreSQL.
- DEP-3: Added deployment navigation and booking/edit/completion forms, active master selection, retained form values on errors, and partner history alongside the current roster. Employee history now requires partner.view because it discloses partner names. The generic list uses `from`/`to` as inclusive occupied-period intersection filters. Browser walkthrough remains pending.
- Validation: `pnpm build` passes for API and web. Focused deployment tests: one passes, one database integration case skips. `pnpm test` passes both web tests but fails eight existing database tests because DATABASE_URL is absent. Docker CLI exists but its daemon is not running. No migration was applied to an unknown database.
- Draft decisions retained: one employee placement per day; early completion before the office date; next-day transfers; cancellation excluded. Expiring-soon monitoring remains in module 04.

Next verification: configure a disposable PostgreSQL DATABASE_URL, run `pnpm migrate`, focused deployment tests, `pnpm test`, and the authenticated/restricted browser walkthrough. Keep the verification checkboxes pending until those checks execute.

### Local PostgreSQL verification · 2026-11-21

Started an isolated PostgreSQL 17 container on localhost port 55432, with separate `wdms_dev` and `wdms_test` databases. All four migrations applied successfully to both databases. The ignored `.env` targets development; regression commands explicitly target the test database.

`pnpm test` against `wdms_test`: all 10 API tests and both web tests pass, with no skips. The deployment integration case verified concurrent create responses of 201/409, inclusive adjacency, extension rollback, early completion and identical retries, single-day bookings, both histories and Viewer write rejection. Updated the older employee HR fixture to include partner.view and added an explicit denial assertion without that linked-data grant.

Historical-overlap migration preflight with seeded conflicts and the browser walkthrough still remain pending. The missing-database limitation in the initial execution record above is resolved.
