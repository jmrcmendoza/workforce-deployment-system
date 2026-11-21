# Workforce workspace interface redesign

**Status** Draft for review · 2026-11-21 · WDMS design 07

**Design reference** [Workforce Deployment System interface study](../../../output/pdf/Workforce-Deployment-System-Design.pdf) (13 pages)

**Companion** [Implementation plan](../plans/2026-11-21-07-workspace-interface-redesign.md)

Staff should be able to find an employee, book or update a placement, and review expiring contracts without losing their place. Apply the study to the existing React workspace, starting with the deployments list. Use live application data and the existing Hono permissions, PostgreSQL constraints, and Manila date rules. The study's names, counts, and dates are illustrative. The requirements below capture its requested behavior and identify implementation choices where it leaves details open.

## Current application

| Area | What is already available | What the redesign adds |
| --- | --- | --- |
| Workspace | `App.tsx` has role-aware horizontal navigation and session handling. | Desktop rail, compact menu, consistent page headings and sign-in layout. |
| Deployments | `Deployments.tsx` shows inline forms and filters status locally. The API supports detail and filtering by employee, partner, status and occupied dates. | List-first workspace, employee picker, applied filter URL, row menu, dialogs and a linkable deployment detail. |
| Employees and partners | Directory search, profiles, direct create/edit routes, status controls and authorized deployment histories. | Shared search/results behavior, in-context forms, durable list context and the partner roster layout. |
| Expiration and dashboard | Both use `ReminderLists`; the dashboard has a separate totals request. Reminder settings and last successful check exist. | Shared follow-up filters, clear queue states, unfiltered queue totals and a readable window for monitoring readers. |
| Administration | Staff and role management already support distinct create/edit payloads and grouped grants. | Account and role dialogs over stable lists and consistent feedback. |

## UI-01 Workspace shell and component styles

Follow the application mockups on pages 1 and 6–13. At 768 px and above, show a forest-green rail with the Workforce identity, current destination, authorized module links, username and Sign out. Use the study's visual order and shared page heading layout. Below 768 px, show the current page and a labelled menu button with expanded state, keyboard dismissal and focus return. Use a single-column layout and keep search and frequent actions above results. Deployment cards show employee, partner, status and planned end, with a named link to the record and actions where permitted. Other tables can reflow into labelled records with their core fields and links. At narrow widths, primary controls and interactive targets have a minimum 44 × 44 px hit area.

| Token | Value |
| --- | --- |
| Navigation, primary action, canvas | `#153F37`, `#176848`, `#F3F6F2` |
| Active, due soon, expired backgrounds | `#E9F2E9`, `#F8EBCF`, `#F8E7E2` |
| Typography | System sans, 32 px desktop page titles, 16 px body, 14 px table cells |
| Geometry | 4 px spacing scale, 8 px radius, 40 px desktop controls, 48 px default table rows |
| Dialog widths | 560 px record forms and 720 px role groups, constrained by the viewport |

Use text alongside each status color and visible focus rings on light and dark surfaces. Keep meaningful table headings and a single logical tab sequence across breakpoints. The study's editorial headings and annotations explain the design. Application headings, field labels and actionable copy come from the interface mockups.

## UI-02 Applied filters, history and result states

| Surface | Applied URL keys | Input behavior |
| --- | --- | --- |
| `/deployments` | `employeeId`, `partnerId`, `status`, `from`, `to` | Search suggestions are local draft text. Selecting one employee applies their ID. Partner and status apply immediately. More filters edits partner, status and dates as one draft. |
| `/employees`, `/partners` | `q`, `status` | Employee name or identifier, or partner name, applies after a 250 ms pause. Status applies immediately. |
| `/reminders`, `/dashboard` follow-up | `kind`, `q`, `partnerId` | `kind` defaults to `expiring`. Employee name or identifier applies after a 250 ms pause. Partner and queue selection apply immediately. |

- Seed controls from the URL on entry, refresh and Back/Forward. Replace the current history entry for debounced text. Push one history entry for an explicit selection, chip removal, Clear all or batch Apply when applied values change. Clearing resets the current section's search and filters, with the selected expiration queue retained. The list endpoints return full arrays today. A filter change starts at the top of the result set and resets the page to 1 for any paginated presentation.
- Show readable, removable chips for applied criteria, including employee and partner names resolved from authorized data. Keep identifiers as strings, including leading zeros. Suggest employees using the existing employee register query, showing name and identifier. Search after 250 ms, support arrow keys and Enter, and use Escape to close suggestions before dismissing a parent dialog. Use authorization-checked lookups for bookmarked IDs. A well-formed missing ID stays visible as an unavailable selection with a removal control. Drop malformed handled values before requesting data and explain filters the view could not restore. Use existing sign-in and access-denied flows if session or grants change.
- More filters starts with the applied values. Apply validates and commits the whole draft once. Cancel, Close and Escape discard it. Validate real date-only values and ordered bounds. `from` and `to` are optional inclusive bounds against the occupied interval, which ends at `completedOn` when present, otherwise at `end`.
- When a request starts, show a loading state on first load or keep the last successful rows with “Updating results.” Only the latest response may update results or announce the count. On a refresh error show Retry and mark any retained rows as previous results. Clear retained data on session or grant loss. Show a zero-match state and Clear filters only after a successful applicable response. A successful empty unfiltered list gets its own message.
- Register links and Back to employees or business partners restore the prior applied view. Save scroll and a record focus target in navigation state tied to the authorized account and list entry. Restore after rows render, falling back to the results heading if the focused row is gone. Scope return targets to known routes and valid filter keys.

## UI-03 Accessible dialogs and write feedback

Use one labelled dialog pattern with an inert background, initial focus on the first meaningful field, contained Tab and Shift+Tab, and focus restoration to the trigger or results heading. On compact screens use a full-screen, single-column form with an internally scrolling body. Keep the footer reachable when the on-screen keyboard opens. Give Close, Escape and Cancel the same dismissal path. For changed record forms, ask whether to keep editing or discard. Filter drafts close and discard directly. A pending save blocks repeat submission and dismissal until the result arrives.

Keep form inputs on validation, conflict and request errors. Associate visible inline errors with their inputs, focus the first invalid field and use a form-level message for errors that span fields. Preserve server validation. If machine-readable fields are needed, extend error responses with optional `code` and `fieldErrors` while retaining the HTTP status and `error` text. Use this for actionable cases such as duplicate identifier and deployment overlap. An unexpected error remains readable even when it contains no field mapping.

Treat a successful mutation response as the save receipt. Close the form, restore focus, announce success and refresh the active view independently. A failed refresh offers read Retry without reopening the form or inviting another write. If the write response itself is lost, say the outcome could not be confirmed and let the user inspect refreshed records before submitting again. Keep passwords out of durable drafts, receipts and logs.

## UI-04 Deployments

Render the result count and desktop columns Employee, Business partner, Start, Planned end, Final day, Status and permitted row actions. Make the employee label on the row/card the link to `/deployments/:id`. The detail uses the existing API and shows the placement, notes, planned dates, final day and lifecycle status, with authorized links to the employee and partner profiles. The receipt and detail share the same return mechanism so the filtered list can be restored. A create-only user with the linked-record grants can still book from the workspace and receive a success message. A detail link requires read access.

| Workflow | Required behavior |
| --- | --- |
| Book deployment | Open from the page heading. Choose an active employee and partner, inclusive start and planned end, and optional notes. On success announce “Deployment booked.” When confirmed absent from the refreshed view, offer View deployment if permitted. If refresh fails, offer the same link alongside Retry when permitted. |
| Edit / extend | Open the named row menu on an incomplete placement with edit access. Show employee and partner as context. Edit dates and notes, retain values on reversed dates or overlap, and let staff revise the affected interval. Transfers use a separate placement. |
| Complete deployment | Open separately from Edit / extend for an incomplete placement with an eligible final day and completion access. Show employee, partner and the allowed range from start through the earlier of planned end or yesterday in Manila. Confirm with Record completion. Preserve planned dates in the record and classify the result as Completed. |

Keep date-only payloads as `YYYY-MM-DD` and format them without browser time zone drift. Today/yesterday and status boundaries use `Asia/Manila`. Use `GET /api/deployments` with the five existing applied keys, `GET /api/deployments/:id` for detail and the current write routes. The list and detail require `deployment.view`, `employee.view` and `partner.view`. Booking requires `deployment.create`, `employee.view` and `partner.view`. Edit and completion controls on the row or detail additionally require `deployment.edit` and `deployment.manage` respectively. Keep the database overlap rule and transaction behavior as the final authority.

## UI-05 Employees and business partners

The employee register shows name, identifier, email and status. Names open the profile, with contact details and assignment history when the viewer holds employee, partner and deployment read grants. The create dialog requires name and identifier, shows initial Active status, and leaves email and phone optional. The same form edits contact details. Associate duplicate-identifier errors with Identifier and retain the draft across failed writes. Keep the employee draft account- and grant-scoping rules when recovering from session expiry. Show status changes only with `employee.manage`.

The partner directory shows partner name, contact person and status. The profile shows contact name, email, phone and status, and an as-of-Manila current roster when the viewer holds partner, employee and deployment read grants. Keep deployment history reachable from the profile. The partner dialog requires name with optional contact name, email and phone. Surface the existing conflict when current or upcoming placements block deactivation. Show status changes only with `partner.manage`.

Standard add/edit commands open dialogs over the directory or profile. Existing direct `/employees/new`, `/employees/:id/edit`, `/partners/new` and `/partners/:id/edit` URLs still resolve through the same forms and grant checks. A create-only user gets the create entry point without fetching a restricted directory. Create/edit receipts and profile links follow the available read grants.

## UI-06 Contract expiration and dashboard

Contract expiration shows the configured window, Expiring soon and Expired counts, the current queue, and the last successful check in Manila time. Queue counts describe the unfiltered snapshot. The shared toolbar filters the selected queue and announces its matching count. Expiring soon includes active placements with days remaining from zero through the configured lead time. Expired includes past-end placements awaiting completion. Show days remaining or overdue, including “Due today” at zero.

For a current unfiltered empty Expiring soon queue, show “No assignments expiring in the next N days,” with a zero-day variant for today. For an empty filtered queue, show Clear filters. For a stale snapshot, show the last successful timestamp and its office date with the previous state and a Refresh action. When no successful check exists, show Unavailable. Refresh retries the read. Reminder settings uses a dialog and requires `monitoring.manage`. The existing successful settings write publishes a refreshed snapshot in the same transaction. Refresh the list and announce the new window and check timestamp when confirmed by the read.

Support an opt-in `GET /api/reminders?kind=expiring&includeSummary=1` response so the monitoring page can get `summary: { leadDays, expiring, expired }` with its rows. Read the window and unfiltered counts in the existing repeatable-read transaction, alongside `checkedAt`, `officeDate` and `status`. Use `null` counts for an unavailable snapshot and zero for a successfully checked empty queue. Requests without the option keep the existing response shape. Use the existing reminder read grants and keep the settings endpoint limited to managers. Settings-only users may open settings through the page without requesting rows.

The dashboard shows six totals for the Manila office date. Future-only bookings leave an active employee unassigned today. An active placement due soon contributes to both totals. Show a loading placeholder and Unavailable for missing expiration data. Keep stale expiration counts labelled with their last check. Use the existing `/api/dashboard` aggregate contract and request the dashboard follow-up independently. `dashboard.view` alone grants aggregate totals. Named rows and detail links require the existing reminder read grants as well. The follow-up filters affect only the list.

## UI-07 Administration and UI-08 sign-in

Under Administration, Staff accounts and Role groups keep the `/users` and `/roles` destinations. Add staff account uses username, password of at least 12 characters, and one role group. Editing identifies the existing username and exposes role and active status. Use Create account and Save changes as the primary actions. Add/Edit role group uses the wider dialog with permissions grouped by module and readable labels such as Change status and Complete deployments. Retain existing grant names, validation, role/active-state safeguards and access refresh after a save. If a change removes current access, close the dialog and follow the existing authorization flow without retaining protected rows.

The sign-in screen uses the Workforce brand panel and one visible sign-in form with persistent labels, `username` and `current-password` autocomplete, Enter submission and a Show/Hide password control with an accessible state. During submission show “Signing in…”. For rejected credentials show “Check your username and password and try again” by the form, with the username preserved. After sign-in, restore an allowed workspace URL and its applied query, or open an allowed landing page. With no modules, show the existing account state. Sign out clears in-memory protected view and draft state.

## Implementation choices

- Put Dashboard first visually and use it as the default landing page when the account has access. Otherwise use the first allowed destination. Deep links take precedence after sign-in when allowed, including create-only paths. Keep Access denied for a blocked route accessed by an already signed-in user.
- Add a browser route for deployment detail using the existing read endpoint. This gives the filtered-out receipt and compact cards a durable destination. Keep desktop row edit/complete actions and existing linked profiles reachable.
- Use a URL-driven filter state and the existing browser-history APIs. Keep list endpoints array-based and treat the study's pagination reset as a reset to the first result. Adopt the read-only reminder summary as the only new list query option. Plan for zero database migrations.

## Acceptance checks

| Requirement | Verification |
| --- | --- |
| UI-01 | Compare the authorized desktop rail and the under-768 px workspace to pages 1 and 12. At 390 px and 767 px, reach filters, booking, details and save controls using touch and keyboard. Verify the 768 px boundary, focus visibility and long-label wrapping. |
| UI-02 | Search `007`, open and edit its employee, then return with search, scroll and focus restored. In Deployments, select an employee, apply partner and dates, remove one chip, reload, then use Back/Forward. The URL, controls, count and rows agree. Delay an earlier response and fail a later read. Previous rows are labelled, Retry succeeds and the latest successful count is announced. |
| UI-03 | Open a form by keyboard, cycle focus, edit, dismiss and keep the draft. Confirm discard, then reopen cleanly. Try duplicate identifier and overlap, with values retained and focus on the problem. Double-submit and fail the post-write list refresh. One mutation succeeds and the receipt remains available. |
| UI-04 | Book a single-day placement and verify it in both profiles. Book under a filter that excludes it and follow View deployment. Test inclusive date overlap, before-today completion, retained planned end, and read-only and create-only accounts. |
| UI-05 | Verify leading zeros, optional contact fields, direct form URLs, roster and history permission checks, and blocked partner deactivation with current or upcoming placements. |
| UI-06 | Use current, stale and unavailable snapshots. Change the lead time with a manager. Verify queue counts stay steady under filtering, and a dashboard-only user sees totals without named rows or detail links. |
| UI-07 | Create and edit an account and a role in dialogs. The list stays in place, edit has no credential field, and access changes are reflected after save. |
| UI-08 | Try keyboard sign-in, Show/Hide and rejected credentials. Verify permitted deep-link return, fallback landing, and protected state clearing on sign-out or grant loss. |
