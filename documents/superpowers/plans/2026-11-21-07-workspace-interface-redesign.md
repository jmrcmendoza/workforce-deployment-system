# Workforce workspace interface redesign implementation plan

**Goal** Apply the interface study across the existing workforce application, with a usable Deployments release first.

**Architecture** Extend the React/Vite workspace and existing `Button`, request client, grant catalogue and date rules. Reuse the current Hono routes and PostgreSQL data model.

**Stack** TypeScript, React, Vite, CSS, Hono, Prisma/PostgreSQL and Node's test runner.

**Design** [Workspace interface redesign specification](../specs/2026-11-21-07-workspace-interface-redesign-design.md)

Work through the tasks in order. Tasks 1–3 form the first release and its patterns become the base for Tasks 4–6. Run commands from the repository root. Paths marked proposed are implementation files to create as needed. Test with permitted staff accounts and a disposable PostgreSQL database.

## Task 0 Verify the current application

- [x] Locate the existing application entry points, API filters, write routes, role checks, reminder contracts and module tests. Match the interface study to those paths. Use the current code as the implementation baseline for this redesign.
- [ ] Before implementation, start with `git status --short` and run the baseline commands below. Set `DATABASE_URL` explicitly to the disposable database before running `pnpm migrate` or the API tests. Record existing failures before editing.
- [ ] Prepare test accounts with administration, linked deployment reads only, booking without deployment read, employee/partner create only, reminder manage only and dashboard only. Prepare a mixed-status set with a leading-zero identifier, placements near the Manila date boundary, and at least two partners. Use synthetic fixtures and test-only accounts.

```sh
pnpm build
pnpm --filter @wdms/web test
pnpm migrate
pnpm test
```

## Task 1 Build the workspace shell and shared UI (UI-01, UI-03)

**Files** `apps/web/src/App.tsx`, `apps/web/src/styles.css`, `apps/web/src/components/ui/Button.tsx`, with proposed `apps/web/src/components/ui/Dialog.tsx` and `apps/web/src/components/ui/RowActions.tsx`.

- [ ] Add the app palette, spacing, typography and control styles from page 13. Build the authorized desktop rail, page heading, skip link and below-768 px menu. Keep existing module destinations and both administration routes supported. Establish the compact record and responsive form layout in Deployments before applying it elsewhere.
- [ ] Implement labelled dialog, scrollable body, anchored footer, inert background and initial/return focus. Route Escape, Close and Cancel through one discard decision for dirty record forms. Confirm dismissal without dropping focus or making the background reachable. Use the mobile keyboard viewport in the layout check.
- [ ] Build a named row-action control with keyboard invocation and dismissal. Keep semantic action labels and return focus to the menu trigger when an action dialog closes, with a results-heading fallback. Extend the existing button primitives where useful.
- [ ] Verify `pnpm build`, then exercise keyboard open/close, Tab and Shift+Tab, focus return, and visible focus styles at 1440 px, 768 px and 390 px. A restricted account sees only the destinations it can open.

## Task 2 Implement applied filters and result refresh for Deployments (UI-02)

**Files** `apps/web/src/Deployments.tsx`, `apps/web/src/api.ts`, `apps/web/src/styles.css`, and proposed `apps/web/src/listFilters.ts` and `apps/web/src/components/ui/FilterToolbar.tsx`. Use `apps/api/src/deployments.ts` and `apps/api/tests/deployments.test.ts` for the existing filter contract.

- [ ] Write focused cases in the existing web Node suite for parsing, serializing, history mode and resetting filters. Cover malformed URL input, one-sided dates, date order, leading-zero search text, and keeping the expiration queue selected on Clear all. Put pure URL tests in `apps/web/tests/list-filters.test.ts`.
- [ ] Drive Deployments from `employeeId`, `partnerId`, `status`, `from` and `to`. Use `popstate` and deterministic serialization. Keep suggestion text and the More filters draft local. Resolve authorized labels on bookmarked IDs and recover from an unavailable selection with a removable chip. Search employees after 250 ms through the existing employee endpoint, including inactive employees for historical search. Use a separate active-only query in booking.
- [ ] Connect quick filters, chips, Clear all and batch Apply to `GET /api/deployments`. Keep concise loading, updating, previous-results/error, empty-list and zero-match feedback. Extend `api.ts` with an opt-in refreshing behavior for lists that preserves existing `useResource` callers. Abort superseded reads and guard against out-of-order completion, including a slow initial load when a filter changes. Retry the latest applied query and isolate previous rows to the authorized account and list surface.
- [ ] Check the existing API regression coverage for occupied-period filters. Add a focused case if it misses a same-day boundary or a completed placement whose planned end extends beyond the actual final day. Run `pnpm --filter @wdms/web test` and the deployment API test. In a browser, apply partner and dates together, cancel a second draft, remove a chip, reload, and use Back/Forward. Delay two responses and confirm the newest applied response owns the count.

## Task 3 Complete the Deployments release (UI-01–UI-04)

**Files** `apps/web/src/App.tsx`, `apps/web/src/Deployments.tsx`, shared dialog, row actions and request code. Extend `apps/api/src/app.ts` and `packages/shared/index.ts` only where optional error metadata is needed. Reuse `apps/api/src/deployments.ts` and `apps/api/tests/deployments.test.ts` for date and integrity coverage.

- [ ] Replace inline forms with Book deployment, Edit / extend and Complete deployment dialogs. Build a compact card with a detail link and permitted actions. Use the existing API for reads and writes. Add `/deployments/:id` with a link back to the originating filtered view and handle loading, forbidden and missing IDs. Keep the booking entry point working for eligible accounts without deployment read.
- [ ] Render names, labels and inclusive dates from the current records. Use Manila date formatting and a completion limit equal to the earlier of the planned end or yesterday in Manila. Use the current server response for validation and conflicts. Map date and overlap errors to the affected control or range and leave entered values available. Preserve the completed placement's planned end.
- [ ] Guard against repeat submission before the first await. Produce the receipt from the returned record, close the modal and refresh independently. When the saved ID is absent from the refreshed filtered list or the refresh fails, give eligible readers View deployment. On refresh failure, show read Retry without converting the saved write into a failed form. On an uncertain write outcome, surface that uncertainty and allow inspection of the latest records.
- [ ] Add an actionable server error code only where the UI needs a stable distinction, preserving the existing HTTP status and `error` message. Cover the new response metadata in API tests and keep existing date, overlap, permission and completion regressions. Exercise duplicate clicks and Enter presses, plus a failed post-write read, and verify the database has one created record.
- [ ] **First release gate.** Run the focused checks below and compare with PDF pages 1–5 and 12–13. Verify desktop and compact layouts, keep/discard, filtered-out receipts, create-only and read-only access, and recovery from a delayed or failed refresh. Release this slice once UI-01–UI-04 pass for Deployments.

```sh
pnpm --filter @wdms/web test
pnpm --filter @wdms/api exec node --test tests/deployments.test.ts
pnpm build
```

## Task 4 Apply the patterns to employee and partner registers (UI-02, UI-03, UI-05)

**Files** `apps/web/src/Employees.tsx`, `apps/web/src/Partners.tsx`, `apps/web/src/employeeDraft.ts`, shared filters and dialog. Validate against `apps/api/tests/employees.test.ts`, `apps/api/tests/partners.test.ts` and `apps/web/tests/employee-draft.test.ts`.

- [ ] Apply debounced search, immediate status selection, chips and result feedback to both directories. Capture the applied register URL, scroll and focused record before entering a profile. Restore the list when staff return, including after editing. Keep grant checks on stored return state and reject destinations outside the respective register.
- [ ] Reuse the creation and edit form fields inside the dialog. Keep direct URLs and create-only entry points functional. Reuse the account-scoped employee draft recovery logic. Bind duplicate identifier feedback to Identifier and check that `007` remains a string in search, profile and picker. Verify manage-only controls and the blocked-deactivation message without changing status rules.
- [ ] Show the authorized current roster and its Manila context on the partner profile, with history reachable and contact details in view. Verify that both employee and partner histories require the linked read grants. Do the employee search/edit/return walkthrough from page 13 and run the employee and partner API tests and web suite.

## Task 5 Apply the patterns to contract expiration and dashboard (UI-02, UI-03, UI-06)

**Files** `apps/web/src/Reminders.tsx`, `apps/web/src/Dashboard.tsx`, `apps/api/src/expiration.ts`, `apps/api/src/app.ts`, `packages/shared/index.ts`. Extend `apps/api/tests/expiration.test.ts` and `apps/api/tests/dashboard.test.ts` where behavior changes.

- [ ] Add the opt-in `includeSummary=1` contract and assert that the old query returns its prior shape. In the reminder snapshot transaction, read the lead window and group unfiltered reminder counts for both queues. Cover a filtered response with unchanged totals and current, stale and unavailable snapshots. Verify an authorized monitoring reader can see window/count data without gaining settings or dashboard access.
- [ ] Move lead time editing into a settings dialog with its existing limits and permissions. After the mutation succeeds, refresh the snapshot and render its new window and last successful check. Keep the last confirmed snapshot marked as previous when the read fails. Verify a settings-only account can save without requesting the list.
- [ ] Reuse the toolbar and feedback across the two expiration queues and the dashboard follow-up. Render queue counts, the last check, zero-day wording and filtered/no-queue messages. Restyle the six office totals and keep their request independent of follow-up changes. Verify aggregate-only users trigger neither named list nor partner option requests.
- [ ] Run the expiration and dashboard tests. With a fixed Manila clock, verify stale and unavailable states and the current empty queue. In the browser, change the lead window, filter the follow-up and confirm that aggregate totals and unfiltered tab counts stay steady under search.

## Task 6 Apply the patterns to administration and sign-in (UI-01, UI-03, UI-07, UI-08)

**Files** `apps/web/src/Roles.tsx`, `apps/web/src/App.tsx`, `apps/web/src/styles.css`, shared dialog. Use `apps/api/tests/roles.test.ts` for existing account, role and session safeguards.

- [ ] Move account and role forms into dialogs with separate create and edit submit labels. Use the wider form for module-grouped permissions. Remove the create password from memory when the dialog closes. Keep the account's username, role and active-state edit contract, existing safeguards and current-grant refresh when an account or role changes.
- [ ] Implement the split brand/sign-in layout and its compact form. Keep password-manager attributes and support Enter, Show/Hide, a pending label and the in-form rejected-credentials message. Preserve the username after rejection. On sign-in, resolve the same-origin route, its query and current grants. For `/` or a blocked destination following sign-in, land on Dashboard when allowed or the first allowed module. Cover the zero-modules account and sign-out cleanup.
- [ ] Run the roles API test and web build. Use a keyboard to create and edit accounts and roles, verify focus recovery after a grant change, and walk through a permitted and a blocked deep link from sign-in.

## Task 7 Verify the redesign across modules

- [ ] Run `pnpm build` and `pnpm test` with the disposable database configured. Start `pnpm dev` and run the specification's acceptance table through the same routes staff use.
- [ ] Compare the implemented screens and their interaction states to PDF pages 1–13. Record desktop, 768 px and compact results, including a mobile viewport with an on-screen keyboard. Verify long names, form error wrapping, touch targets and keyboard-only operation.
- [ ] Repeat with administrator, read-only, create-only, settings-only and aggregate-only accounts. Revoke a grant during a stale or failed request and check that protected data and controls are removed. Retry a failed read and verify the same applied query, then reload a filtered URL and inspect its result and focus state.
- [ ] Record observed results by UI-01 through UI-08. Include any design deviations and reproducible remaining issues. Delivery requires passing automated regressions and the applicable browser checks.

## Implementation and verification

The redesign is implemented across the workspace. Deployments uses the existing filter and write endpoints and a new browser detail route. Contract expiration requests the opt-in summary. The implementation uses the existing PostgreSQL schema.

| Requirements | Observed result |
| --- | --- |
| UI-01, UI-03 | Chromium desktop and compact checks at 1440, 768, 767 and 390 px covered the menu, dialog focus containment, keep/discard, and restoration to the results heading when a row disappears. Reducing the compact viewport to 440 px high kept the footer visible while the form body scrolled. |
| UI-02, UI-04 | Keyboard employee selection, inclusive filters, reload and Back/Forward passed. A delayed response did not replace newer results. Two submit events produced one booking, and the receipt survived a failed refresh. Overlap errors retained dates. Completion preserved the planned end. |
| UI-05 | Editing an employee found by `007` restored the search and row focus. The duplicate error stayed with the identifier. The partner profile showed the current roster, and the existing placement guard blocked deactivation. |
| UI-06 | Filtering preserved unfiltered queue counts. Saving the reminder window published a new check. API tests covered stale and unavailable snapshots. The aggregate-only browser session made no requests for named rows or partner options. |
| UI-07, UI-08 | Account and role dialogs saved against the live test API. Browser checks covered credential rejection, Show/Hide, allowed and blocked deep links, sign-out, restricted entry points, and a grant revoked while the staff member was signed in. |

`pnpm build` passed. `pnpm test` passed 22 API and six web tests against an isolated PostgreSQL 17 instance. Browser verification used the Vite production build with the Hono API and synthetic staff accounts on localhost. A physical phone keyboard and Safari remain outside the verified browser coverage.
