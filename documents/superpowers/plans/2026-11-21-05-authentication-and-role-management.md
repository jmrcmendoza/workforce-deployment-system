# Authentication and role management implementation plan

**Goal** Administrators manage application accounts and role groups. Users sign in and out, and the backend checks their current role before returning data or accepting a change.  
**Architecture** Keep existing role names and account references. Use a shared catalogue of valid grants, one role per account and a single grant resolver for login and later requests. Scope decisions stay on the backend.  
**Stack** TypeScript, Hono, Zod, Prisma/PostgreSQL, React/Vite and Node's test runner.  
**Design** [2026-11-21-05-authentication-and-role-management-design.md](../specs/2026-11-21-05-authentication-and-role-management-design.md)  
**Dependency** Day 1 session foundation can proceed first. Add module grants before those module routes are integrated. The four role templates and account editor can follow.

Work through the checkboxes in order. All commands start at the repository root. Use the development workspace and a disposable PostgreSQL test database for database fixtures. Several modules touch the same app router, shared types and migrations. Integrate those edits against the current checkout.

## Requirements and tasks

| Design ID | Implement and verify |
|---|---|
| AUTH-1 | Task 1 · Expand grants without invalidating existing sessions or users |
| AUTH-2 | Task 2 · Manage four templates and custom role groups |
| AUTH-3 | Task 3 · Deliver admin screens and permission-aware navigation |

## File map

| Action at review | File | Responsibility |
|---|---|---|
| Extend or verify | `packages/shared/index.ts` | Expand grants without invalidating existing sessions or users; Manage four templates and custom role groups |
| Extend or verify | `apps/api/src/session.ts` | Expand grants without invalidating existing sessions or users |
| Extend or verify | `apps/api/src/app.ts` | Expand grants without invalidating existing sessions or users; Manage four templates and custom role groups; Deliver admin screens and permission-aware navigation |
| Extend or verify | `apps/api/src/account.ts` | Expand grants without invalidating existing sessions or users; Manage four templates and custom role groups |
| Proposed new path | `apps/api/src/roles.ts` | Manage four templates and custom role groups |
| Proposed new path | `apps/web/src/Roles.tsx` | Deliver admin screens and permission-aware navigation |
| Proposed new path | `apps/web/src/App.tsx` | Deliver admin screens and permission-aware navigation |
| Proposed new path | `apps/api/tests/roles.test.ts` | Executable API and database regression checks |

## Task 0 · Verify the starting point

- [ ] Inspect the existing implementations and current worktree before choosing which files to create.

```sh
git status --short
rg -n "signIn|currentUser|signOut|employeeGrants|roleName|requireGrant" apps/api/src packages/shared
rg --files apps/api apps/web packages/shared
```

Expected at design review: Role, Account and Session exist. signIn/currentUser filter grants through employeeGrants. account.ts currently bootstraps hr or viewer. Sessions already use hashed token digests, active-account checks, eight-hour expiry and an HTTP-only cookie. Where a proposed page or test already exists, extend the existing entry point.

- [ ] Confirm the local test connection and install workspace dependencies if needed. Use the repository's Node and pnpm versions. Generate the Prisma client and apply the current migrations to the disposable database with `pnpm generate` and `pnpm migrate`. Export DATABASE_URL for that database in the shell so the Prisma CLI and Node test process use the same connection. Use isolated fixture rows per case and release the Prisma connection during teardown.

## Task 1 · Expand grants without invalidating existing sessions or users (AUTH-1)

**Files** `packages/shared/index.ts`, `apps/api/src/session.ts`, `apps/api/src/app.ts`, `apps/api/src/account.ts`. Test in `apps/api/tests/roles.test.ts`.  
**Interface** Existing POST/GET/DELETE /api/session shapes remain usable. Return validated current grants on each protected request.

- [ ] **Write the regression case.** In the Node test suite, prefix the case name with `AUTH-1`. Give a session a valid partner grant, change the stored role, and replay the same request. Check login and later session reads yield the same grants. Replay a logged-out cookie. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="AUTH-1" tests/roles.test.ts
```

- [ ] **Implement the slice.** Replace the employee-only whitelist with a shared module catalogue and grant resolver. Retain employee grant strings. Keep account activation/expiry checks and logout invalidation.
- [ ] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. New valid module grants survive resolution, revoked grants disappear on next request and logged-out sessions return 401.

## Task 2 · Manage four templates and custom role groups (AUTH-2)

**Files** `apps/api/src/roles.ts`, `apps/api/src/app.ts`, `apps/api/src/account.ts`, `packages/shared/index.ts`. Test in `apps/api/tests/roles.test.ts`.  
**Interface** GET/POST /api/roles, PATCH /api/roles/:name, GET/POST /api/users and PATCH /api/users/:id. Only an administrator manages accounts and groups.

- [ ] **Write the regression case.** In the Node test suite, prefix the case name with `AUTH-2`. Start with existing hr and viewer rows. Apply template initialization twice. Create a custom employee-read group; assign it to a user, deactivate the user, then inspect the previous session. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="AUTH-2" tests/roles.test.ts
```

- [ ] **Implement the slice.** Map existing names to HR and Viewer templates. Add Administrator and CEO and a repeatable trusted bootstrap for the first admin. Preserve manual changes on repeated initialization. Validate all grants before atomic role replacement. Exclude hashes and session digests from API responses.
- [ ] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. Four distinct templates exist, custom settings survive a second startup, assigned users have one role and disabled users receive 401.

## Task 3 · Deliver admin screens and permission-aware navigation (AUTH-3)

**Files** `apps/web/src/Roles.tsx`, `apps/web/src/App.tsx`, `apps/api/src/app.ts`. Test in `apps/api/tests/roles.test.ts`.  
**Interface** Account and role editors call the admin endpoints. Non-admin users receive their own effective grants through the session endpoint.

- [ ] **Write the regression case.** In the Node test suite, prefix the case name with `AUTH-3`. Using HR, Viewer, CEO and a custom user, exercise register writes, dashboard reads, restricted identities and the direct role-edit endpoint. Exercise the HTTP contract with `createApp(db).request(...)` and a signed-in fixture account where applicable. Keep browser-only expectations for the UI walkthrough.
- [ ] **Run the focused case.** Expected before editing: the missing behavior fails at the assertion being added. If the current branch already satisfies the assertion, retain it as a baseline and implement only the remaining work.

```sh
pnpm --filter @wdms/api exec node --test --test-name-pattern="AUTH-3" tests/roles.test.ts
```

- [ ] **Implement the slice.** Build role editing from the grant catalogue. Render only relevant module actions. Refetch session/access after an access denial or role edit. Render denied and expired-session states separately.
- [ ] **Verify the result.** Repeat the focused command after generating the client and applying any new migration to the test database. A viewer cannot mutate deployments via UI or API. CEO totals can be granted independently of staff details. An admin can change a role and see the change take effect.

## Task 4 · Integration and self-review

- [ ] Use these assertion examples inside the relevant tests. Bind the variables to actual responses or fixture reads.

```ts
assert.equal(before.status, 200)
assert.equal(afterGrantRemoval.status, 403)
assert.equal(afterDeactivation.status, 401)
```

- [ ] Run the module suite and both builds. Each command should exit successfully, and all three requirement groups should execute.

```sh
pnpm --filter @wdms/api exec node --test tests/roles.test.ts
pnpm build
pnpm test
```

- [ ] Run `pnpm dev` and walk through the staff workflow in the design with an authorized account and a restricted account. Check loading, empty and denied states at the normal navigation entry point.
- [ ] Record observed results for AUTH-1 through AUTH-3, including any decision that differs from the draft. Tests and implementation remain pending until verified on the execution branch.

[Design contract](../specs/2026-11-21-05-authentication-and-role-management-design.md) · [MVP delivery plan](../../mvp-plan.md)
