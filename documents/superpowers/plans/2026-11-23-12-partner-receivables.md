# Partner receivables implementation plan

Build a manual receivables workflow for business partners, from posting a charge through collecting payment and reviewing the balance. Staff choose each charge's service period, including monthly and quarterly periods. [Design and acceptance criteria](../specs/2026-11-23-12-partner-receivables-design.md)

## 1. Define the records, API contract, and grants

- [x] Add the **Receivables** group and its six grants to `packages/shared/index.ts`. Define the read prerequisites once and share them between API authorization and web navigation. Add shared draft, list, detail, activity, and partner summary types, plus the allowed status and due-date filter values. Represent money as decimal strings and office dates as `YYYY-MM-DD`.
- [x] Add the receivable, payment, activity, and retry records to `apps/api/prisma/schema.prisma` and create a versioned migration. Use exact fixed-precision amounts, date-only fields, foreign keys to partners and staff accounts, indexes for partner and due-date queries, and ordered history per receivable. Add database constraints for single-record amount and date rules, one reversal per payment, and unique retry keys in their scope.
- [x] In the migration, append missing receivables grants to the existing `administrator` role. Verify that the new role template picks up the shared catalogue and test the upgrade on an existing Administrator row with the previous grant set. Check that HR and custom role grants stay as configured. Add the grant labels to `apps/web/src/Roles.tsx` and use its existing role editor to assign them.

## 2. Implement the financial workflow and protected reads

- [x] Add the workflow in `apps/api/src/receivables.ts` and wire its endpoints into `apps/api/src/app.ts`. Require `partner.view` and `receivable.view` for every endpoint and verify the action grant for each write. Use the existing session, error, and injected Manila office-clock conventions. Map receivable conflicts and missing records to their own messages.
- [x] Implement manual create, edit, post, and discard. Validate the partner and draft fields. Require a matching draft version for edit, post, and discard. After posting, restrict edits to the documented adjustment and void actions. Keep the original charge and its activity visible.
- [x] Implement payment recording, full reversal, charge and credit adjustments, and void. Lock the receivable before reading the version, lifecycle, and current balance. Validate the target payment belongs to the receivable. Write the state change and its audit event in one transaction. For each `POST`, handle `Idempotency-Key` with a transactional uniqueness check and a persisted successful result. Replay matching requests after authorization and return conflicts for mismatched keys.
- [x] Centralize net billed, net paid, outstanding, and overdue rules. Pre-aggregate payment and adjustment values by receivable so multiple payments and adjustments do not multiply totals. Derive the same amounts for write validation, the register, detail, and partner summary. Validate the optional inclusive `dueFrom` and `dueTo` bounds and the `dueWindow` presets. Apply due-date, status, and partner filters together before pagination in the database. Sum the full set of applicable posted balances for the partner summary and use the same captured Manila date for each read's preset and overdue calculations.

## 3. Add the staff screens

- [x] Add `apps/web/src/Receivables.tsx` and wire `/receivables`, `/receivables/new`, `/receivables/:id`, and `/receivables/:id/edit` into `apps/web/src/App.tsx`. Reuse workspace navigation, filter, date, dialog, and API error components. Provide separate partner, status, and due-date controls, with custom Due from and Due to fields and the Before today and Today or later presets. Preserve the other filter selections when changing any one filter, reset pagination, and restore selections from the URL. Include loading and empty states and check direct navigation and refresh under the same grants as the API.
- [x] Add the draft form and receivable detail actions. Display the original charge, amounts, terms, payment history, and activity. Gate actions by grant and lifecycle. Reuse a submission key for retrying the same `POST`, show stale-draft or balance conflicts, and refresh detail and totals after committed writes. Preserve user input when validation or transport fails.
- [x] Add a permission-gated summary to `apps/web/src/Partners.tsx`, with links to the register filtered to the current partner and to a draft with the partner preselected for users with `receivable.create`. Render regular partner data independently of summary loading or errors. Verify the screens at desktop and compact widths.

## 4. Verify and prepare rollout

- [x] Add `apps/api/tests/receivables.test.ts` using a disposable PostgreSQL database. Cover the RCV-1 through RCV-6 acceptance cases, including the exact decimal balance calculation, draft version conflicts, open-ended and inclusive due-date ranges, combined status and partner filters, invalid filter input, Manila date boundaries, concurrent payments and corrections, repeat submissions, rollback, and partner deactivation. Assert that every denied write leaves balances and history intact. Verify the new grants and revocation on an active session. Keep the historical migration assertions scoped to the grants those migrations defined.
- [x] Add Playwright coverage using the existing web browser test setup. Verify partner summary and register agreement after a partial payment, quarterly form input, deep-link access, and permission-based controls. Exercise both due-date presets and combine a custom range with a status selection. Verify the filters survive reload and pagination resets when filters change. Check that a partner-only user sees the regular profile and that a receivables reader can see activity without write controls.
- [x] Run the migration, build, API and web tests against the disposable test database. Verify the workflow end to end with synthetic accounts and data.

```sh
pnpm migrate
pnpm build
pnpm test
pnpm --filter @wdms/web test:browser
```

Local verification passed with 38 API tests, 9 web unit tests, and 18 WebKit tests. An upgrade from the previous schema added each Administrator grant once and preserved existing HR and custom role grants. The built frontend, API, and PostgreSQL agreed on the ₱25,000 past-due balance after posting ₱50,000, recording a ₱20,000 payment, and applying a ₱5,000 credit.

## 5. Client review and rollout

- [ ] Walk the client through posting a sample bill, recording a partial payment, and correcting a mistake. Confirm production role assignments, inactive-partner handling, opening balances, and billing assumptions that affect the manual workflow.
- [ ] Apply the receivables migration on the target database before deploying the API and web build.

After the client shares their billing example, scope any follow-up for draft generation, rate and cutoff rules, payment allocation, or billing documents using the same posting and collection workflow.
