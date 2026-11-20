# Contract expiration monitoring implementation plan

**Goal** The backend checks deployment end dates every day, including days when nobody opens the app. Authorized users see in-app lists for approaching and expired deployments.  
**Architecture** Use one global lead time and a daily reconciliation with a clock supplied by the caller. Store a unique result per deployment and a last-success marker. Serialize settings, relevant deployment changes and reconciliation so a late run cannot republish an older snapshot.  
**Stack** TypeScript, Hono, Zod, Prisma/PostgreSQL, React/Vite and Node's test runner.  
**Design** [2026-11-21-04-contract-expiration-monitoring-design.md](../specs/2026-11-21-04-contract-expiration-monitoring-design.md)  
**Dependency** Deployment lifecycle and office date, authenticated reads and administrative settings. Runs inside the backend service.

Work through the checkboxes in order. All commands start at the repository root. Use the development workspace and a disposable PostgreSQL test database for database fixtures. Several modules touch the same app router, shared types and migrations. Integrate those edits against the current checkout.

## Requirements and tasks

| Design ID | Implement and verify |
|---|---|
| EXP-1 | Task 1 · Classify expiry using office calendar dates |
| EXP-2 | Task 2 · Publish one atomic result per deployment and recover missed runs |
| EXP-3 | Task 3 · Expose the monitoring lists and settings |

## File map

| Action at review | File | Responsibility |
|---|---|---|
| Proposed new path | `apps/api/src/expiration.ts` | Classify expiry using office calendar dates; Publish one atomic result per deployment and recover missed runs; Expose the monitoring lists and settings |
| Proposed new path | `apps/api/src/deployments.ts` | Classify expiry using office calendar dates; Publish one atomic result per deployment and recover missed runs |
| Extend or verify | `packages/shared/index.ts` | Classify expiry using office calendar dates |
| Extend or verify | `apps/api/prisma/schema.prisma` | Publish one atomic result per deployment and recover missed runs |
| Proposed new path | `apps/api/prisma/migrations/<new>/migration.sql` | Publish one atomic result per deployment and recover missed runs |
| Extend or verify | `apps/api/src/server.ts` | Publish one atomic result per deployment and recover missed runs |
| Extend or verify | `apps/api/src/app.ts` | Expose the monitoring lists and settings |
| Proposed new path | `apps/web/src/Reminders.tsx` | Expose the monitoring lists and settings |
| Proposed new path | `apps/web/src/App.tsx` | Expose the monitoring lists and settings |
| Proposed new path | `apps/api/tests/expiration.test.ts` | Executable API and database regression checks |

## Task 0 · Verify the starting point

- [x] Inspect the existing implementations and current worktree before choosing which files to create.

```sh
git status --short
rg -n "model Deployment|completedOn|serve\(" apps/api
rg --files apps/api apps/web packages/shared
```

Expected at design review: Deployment contains end and completedOn. The inspected Prisma schema has no reminder settings, result table or last-success marker. server.ts is the backend entry point. Where a proposed page or test already exists, extend the existing entry point.

- [x] Confirm the local test connection and install workspace dependencies if needed. Use the repository's Node and pnpm versions. Generate the Prisma client and apply the current migrations to the disposable database with `pnpm generate` and `pnpm migrate`. Export DATABASE_URL for that database in the shell so the Prisma CLI and Node test process use the same connection. Use isolated fixture rows per case and release the Prisma connection during teardown.

## Task 1 · Classify expiry using office calendar dates (EXP-1)

**Files** `apps/api/src/expiration.ts`, `apps/api/src/deployments.ts`, `packages/shared/index.ts`. Test in `apps/api/tests/expiration.test.ts`.  
**Interface** An active placement with 0 through N days remaining is Expiring soon. Expired placements are Expired. Default N is 14.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `EXP-1`. At January 1 test ends on December 31, January 1, January 15 and January 16. Include an upcoming placement and an explicitly completed one. Repeat at N=0. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [x] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="EXP-1" tests/expiration.test.ts
```

- [x] **Implement the slice.** Reuse deployment lifecycle before assigning a reminder category. Compute differences between date-only values and use the same fixed date for every row in one evaluation.
- [x] **Verify the result.** At N=14 the four dates yield expired, expiring, expiring and no flag. Completed and upcoming placements stay out.

## Task 2 · Publish one atomic result per deployment and recover missed runs (EXP-2)

**Files** `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<new>/migration.sql`, `apps/api/src/expiration.ts`, `apps/api/src/server.ts`, `apps/api/src/deployments.ts`. Test in `apps/api/tests/expiration.test.ts`.  
**Interface** Proposed ReminderSetting, ReminderResult and ReminderRunState models store lead time, keyed rows and last successful office date/time.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `EXP-2`. Run twice on the same day, roll back a simulated failure midway, advance a day during downtime and restart. Overlap a renewal with an in-flight reconciliation. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="EXP-2" tests/expiration.test.ts
```

- [x] **Implement the slice.** Acquire one database reconciliation lock before reading source data. Replace results and success state in one transaction. Recheck on startup and at each daily tick. Coordinate refresh after booking edits and setting changes with the same lock and transaction order.
- [x] **Verify the result.** Retries preserve unique rows. A failed run leaves its predecessor visible. Startup catches up without a browser and a renewal cannot leave an obsolete reminder.

## Task 3 · Expose the monitoring lists and settings (EXP-3)

**Files** `apps/api/src/app.ts`, `apps/api/src/expiration.ts`, `apps/web/src/Reminders.tsx`, `apps/web/src/App.tsx`. Test in `apps/api/tests/expiration.test.ts`.  
**Interface** GET /api/reminders?kind=expiring|expired returns rows and checkedAt. GET/PATCH /api/settings/reminders returns or changes {leadDays}.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `EXP-3`. Change 14 to 7 and reload the list. Try a negative value and an unauthorized PATCH. Simulate a stale snapshot and one without a successful run. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="EXP-3" tests/expiration.test.ts
```

- [x] **Implement the slice.** Validate a whole number, apply admin settings permission and scope detail reads. Show last success and distinguish stale, empty and unavailable results. Expose the committed snapshot for Module 06 to use when it adds the dashboard.
- [x] **Verify the result.** The list reflects the new threshold, invalid settings return 400, and denied writes leave the previous value intact.

## Task 4 · Integration and self-review

- [x] Use these assertion examples inside the relevant tests. Bind the variables to actual responses or fixture reads.

```ts
assert.deepEqual(kinds, ["expired", "expiring", "expiring", null])
assert.equal(afterFailedRun.checkedAt, lastGood.checkedAt)
```

- [x] Run the module suite and both builds. Each command should exit successfully, and all three requirement groups should execute.

```sh
pnpm --filter @wdms/api exec node --test tests/expiration.test.ts
pnpm build
pnpm test
```

- [ ] Run `pnpm dev` and walk through the staff workflow in the design with an authorized account and a restricted account. Check loading, empty and denied states at the normal navigation entry point.
- [x] Record observed results for EXP-1 through EXP-3, including any decision that differs from the draft.

## Implementation notes

| Requirement | Observed result |
|---|---|
| EXP-1 | The unit and signed-in API checks passed for the January 1 boundary at 14 and zero days. Upcoming and completed placements stayed out of both lists. |
| EXP-2 | PostgreSQL checks passed for same-day retries, rollback on a failed state write, startup catch-up, and a concurrent renewal. Booking and completion refreshed the affected rows. |
| EXP-3 | Signed-in API checks verified threshold changes, access grants, rejected values, and stale and unavailable snapshots. Both builds and the 17-test workspace suite passed. |

The scheduler uses midnight Asia/Manila and retries failed checks every minute. Lead time defaults to 14 calendar days and uses the PostgreSQL integer limit of 2,147,483,647 as its upper bound. The administrator bootstrap role manages the setting, and the stock HR role reads the lists. Dashboard integration follows Module 06. The staff browser walkthrough is pending.

[Design contract](../specs/2026-11-21-04-contract-expiration-monitoring-design.md) · [MVP delivery plan](../../mvp-plan.md)
