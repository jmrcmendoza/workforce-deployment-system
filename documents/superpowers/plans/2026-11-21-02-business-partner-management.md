# Business partner management implementation plan

**Goal** Operations staff maintain each partner and can see which employees are deployed there today.  
**Architecture** Backfill existing partners as Active and retain every UUID. Contact fields are proposed as optional. A proposed partner status guard uses the same locking order as booking.  
**Stack** TypeScript, Hono, Zod, Prisma/PostgreSQL, React/Vite and Node's test runner.  
**Design** [2026-11-21-02-business-partner-management-design.md](../specs/2026-11-21-02-business-partner-management-design.md)  
**Dependency** The shared session guard and grant catalogue. Roster integration consumes the date classification from employee deployment management.

Work through the checkboxes in order. All commands start at the repository root. Use the development workspace and a disposable PostgreSQL test database for database fixtures. Several modules touch the same app router, shared types and migrations. Integrate those edits against the current checkout.

## Requirements and tasks

| Design ID | Implement and verify |
|---|---|
| PAR-1 | Task 1 · Extend existing partner rows and expose the directory |
| PAR-2 | Task 2 · Serialize a status change against a booking |
| PAR-3 | Task 3 · Display the current roster and permission-aware partner screen |

## File map

| Action at review | File | Responsibility |
|---|---|---|
| Extend or verify | `apps/api/prisma/schema.prisma` | Extend existing partner rows and expose the directory |
| Proposed new path | `apps/api/prisma/migrations/<new>/migration.sql` | Extend existing partner rows and expose the directory; Serialize a status change against a booking |
| Proposed new path | `apps/api/src/partners.ts` | Extend existing partner rows and expose the directory; Serialize a status change against a booking; Display the current roster and permission-aware partner screen |
| Extend or verify | `apps/api/src/app.ts` | Extend existing partner rows and expose the directory; Serialize a status change against a booking; Display the current roster and permission-aware partner screen |
| Extend or verify | `packages/shared/index.ts` | Extend existing partner rows and expose the directory |
| Proposed new path | `apps/web/src/Partners.tsx` | Display the current roster and permission-aware partner screen |
| Proposed new path | `apps/web/src/App.tsx` | Display the current roster and permission-aware partner screen |
| Proposed new path | `apps/api/tests/partners.test.ts` | Executable API and database regression checks |

## Task 0 · Verify the starting point

- [x] Inspect the existing implementations and current worktree before choosing which files to create.

```sh
git status --short
rg -n "model Partner|partner.name|require_active_employee|employeeGrants" apps/api packages/shared
rg --files apps/api apps/web packages/shared
```

Expected at design review: Partner already has id, name and deployments in schema.prisma. Employee history reads partner.name. The initial SQL contains an employee eligibility trigger. The partner model needs its own status and agreed contact fields. Where a proposed page or test already exists, extend the existing entry point.

- [ ] Confirm the local test connection and install workspace dependencies if needed. Use the repository's Node and pnpm versions. Generate the Prisma client and apply the current migrations to the disposable database with `pnpm generate` and `pnpm migrate`. Export DATABASE_URL for that database in the shell so the Prisma CLI and Node test process use the same connection. Use isolated fixture rows per case and release the Prisma connection during teardown.

## Task 1 · Extend existing partner rows and expose the directory (PAR-1)

**Files** `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<new>/migration.sql`, `apps/api/src/partners.ts`, `apps/api/src/app.ts`, `packages/shared/index.ts`. Test in `apps/api/tests/partners.test.ts`.  
**Interface** GET/POST /api/partners and GET/PATCH /api/partners/:id expose id, name, status and agreed contacts. List supports q and status.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `PAR-1`. Migrate a database containing a partner referenced by employee history. Check that its UUID survives, its status becomes Active, and a newly created partner can be found by name. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="PAR-1" tests/partners.test.ts
```

- [x] **Implement the slice.** Add a forward migration with an Active default. Add strict input validation and partner grants. Replace employee-specific error messages on partner paths with resource-appropriate responses.
- [x] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. The historical link resolves, the POST returns 201 and the filtered directory matches both active and inactive fixtures as requested.

## Task 2 · Serialize a status change against a booking (PAR-2)

**Files** `apps/api/src/partners.ts`, `apps/api/src/app.ts`, `apps/api/prisma/migrations/<new>/migration.sql`. Test in `apps/api/tests/partners.test.ts`.  
**Interface** PATCH /api/partners/:id/status requires partner.manage. A partner with a current or upcoming deployment stays active.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `PAR-2`. Race deactivation with insertion of a future placement for the same active partner. Also attempt a status write via the general edit route with partner.edit alone. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="PAR-2" tests/partners.test.ts
```

- [x] **Implement the slice.** Coordinate the status transaction with deployment eligibility checks, locking employee then partner in booking writes and checking outstanding rows after obtaining the partner lock. Reject status changes via edit-only paths.
- [x] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. The resulting data never contains an inactive partner with an outstanding placement. Edit permission alone returns 403.

## Task 3 · Display the current roster and permission-aware partner screen (PAR-3)

**Files** `apps/api/src/partners.ts`, `apps/api/src/app.ts`, `apps/web/src/Partners.tsx`, `apps/web/src/App.tsx`. Test in `apps/api/tests/partners.test.ts`.  
**Interface** GET /api/partners/:id/deployments?status=Active returns current employee identities and dates. The directory and detail screen use the partner APIs.

- [x] **Write the regression case.** In the Node test suite, prefix the case name with `PAR-3`. Seed current, expiring, upcoming and expired placements. Compare roster membership, then open the partner as a user with only partner.view. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="PAR-3" tests/partners.test.ts
```

- [x] **Implement the slice.** Filter on shared lifecycle rules. Require partner.view, employee.view and deployment.view for named roster entries. Build the directory, profile and form around the same DTOs.
- [x] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. Two current employees appear, including the expiring one. A partner-only user sees the profile and receives 403 on the roster.

## Task 4 · Integration and self-review

- [x] Use these assertion examples inside the relevant tests. Bind the variables to actual responses or fixture reads.

```ts
assert.equal(after.id, before.id)
assert.equal(after.status, "Active")
assert.deepEqual(roster.map(r => r.employeeId).sort(), expectedIds.sort())
```

- [x] Run the module suite and both builds. Each command should exit successfully, and all three requirement groups should execute.

```sh
pnpm --filter @wdms/api exec node --test tests/partners.test.ts
pnpm build
pnpm test
```

- [ ] Run `pnpm dev` and walk through the staff workflow in the design with an authorized account and a restricted account. Check loading, empty and denied states at the normal navigation entry point.
- [x] Record observed results for PAR-1 through PAR-3, including any decision that differs from the draft.

## Implementation results

| Requirement | Observed result |
|---|---|
| PAR-1 | Applied the migration to a disposable embedded PostgreSQL database seeded with a partner and a linked deployment. The UUID and link survived, the status became Active, and the new contacts were null. API tests covered creation, validation, edits, and filters. |
| PAR-2 | API tests covered independent edit and manage grants, rejection of current or future booking conflicts, and attempts to book, transfer, or extend a placement at an inactive partner. The concurrent request test passed with the embedded database. Row locking across independent native PostgreSQL connections still needs a run. |
| PAR-3 | API tests included placements ending today and excluded upcoming, completed, expired, and other partners’ placements. The compiled UI was exercised against the API with HR and partner-only accounts, including directory filters, empty rosters, and denied controls. A live browser walkthrough remains pending. |

Both builds passed and all 10 workspace tests passed with the embedded database. The UI smoke check used a simulated browser because this workspace could not start a local listener. The implementation uses optional contact person, phone, and email fields. The client decision on a business code remains open.

[Design contract](../specs/2026-11-21-02-business-partner-management-design.md) · [MVP delivery plan](../../mvp-plan.md)
