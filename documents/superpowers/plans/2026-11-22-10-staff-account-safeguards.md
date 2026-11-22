# Staff account safeguards implementation plan

Protect the built-in `admin` account from role changes, deactivation, and password changes. Add a staff password-change action under Administration and reuse one password visibility control across the web app. [Design and acceptance criteria](../specs/2026-11-22-10-staff-account-safeguards-design.md)

## 1. Add and migrate the permission

- [x] Register `administration.password.edit` in `packages/shared/index.ts` and add the **Edit staff passwords** label in `apps/web/src/Roles.tsx`. The Administrator template in `apps/api/src/roles.ts` derives its grants from the shared catalogue.
- [x] Add a Prisma migration that appends the grant to the existing `administrator` row if absent. Pin the historical grant fixture in `apps/api/tests/roles.test.ts` to the old catalogue before testing the new upgrade path.
- [x] In `apps/api/src/app.ts` and `apps/api/src/roles.ts`, ensure edits to the built-in role retain the new grant, even when a client omits it. Show the grant checked and disabled for that role in `apps/web/src/Roles.tsx`.

## 2. Protect the built-in admin and add the password endpoint

- [x] Use the bootstrap username as the shared source for recognizing `admin` in the API and UI. Resolve the target in `updateAccount` and reject requests that include `roleName` or `active: false` before writing any field. Allow authorized reactivation through the API for accounts deactivated before this protection.
- [x] Add `PATCH /api/users/:id/password` to `apps/api/src/app.ts`. Keep the existing `/users/*` Administration guard, then check `administration.password.edit`. In `apps/api/src/roles.ts`, validate the password with the existing schema, reject the protected account, and update the staff hash and delete that account’s sessions in one transaction. Use the existing account lookup error mapping and keep credential-bearing details out of error logging.
- [x] In `apps/api/src/session.ts`, recheck the verified hash against the current account row under the existing sign-in lock before creating a session. Cover both orderings of a password change and a sign-in to verify that an old-password session cannot survive a committed change.

## 3. Wire the staff actions and password fields

- [x] Pass the current password-edit capability from `apps/web/src/App.tsx` into `apps/web/src/Roles.tsx`. Render **Protected account** in place of row actions for `admin`. Show **Change password** only for eligible targets and callers. Use the existing dialog, pending, error, and focus behavior. Refresh session access after a self-change so the operator returns to sign-in.
- [x] Add a reusable password field under `apps/web/src/components/ui/` using the existing Lucide eye icons. Use it on sign-in, staff creation, and password change. Keep visibility local to each field, tie the button name to its current action, and reset the field to masked on sign-in failure. Update the shared password styles in `apps/web/src/styles.css` so the button stays inside the field without overlapping input text or help text.

## 4. Verify and prepare rollout

- [x] Extend `apps/api/tests/roles.test.ts` to cover fresh and upgraded role grants, the exact `admin` target, other staff assigned to Administrator, a custom role with both grants, callers missing either grant, and a grant revoked after sign-in. Verify validation, credential replacement, targeted session revocation, rejected writes, and the concurrent sign-in regression. Use synthetic accounts and a disposable PostgreSQL database.
- [x] Add browser coverage for the protected admin row, staff deactivation, the conditional **Change password** action, submit and cancel behavior, and the eye toggle across all three forms. Use the existing Playwright setup to verify keyboard and touch behavior at compact and desktop widths. Exercise a failed sign-in and dismiss and reopen a password dialog to verify the password starts empty and masked.
- [x] Build and run the checks from the repository root with `DATABASE_URL` set to the disposable test database.

```sh
pnpm migrate
pnpm build
pnpm test
pnpm --filter @wdms/web test:browser
```

- [x] Verify the built frontend and API together on localhost with synthetic accounts. Confirm a signed-in Administrator can reach the new action after refreshing, change a fixture account’s password, and sign that staff account in with the replacement. Verify that changing your own password returns you to sign-in.
- [ ] Before rollout, confirm the existing `admin` account’s assignment, since the lock applies to its stored role. Apply the grant migration before deploying the new API and frontend.
