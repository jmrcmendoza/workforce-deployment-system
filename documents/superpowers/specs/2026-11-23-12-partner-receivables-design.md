# Partner receivables design

**Status** Implemented for client review · November 23, 2026 · WDMS module 12

## Workflow and scope

Staff create a manual receivable for a business partner, review the draft, and post it to the partner's balance. They record full or partial payments, look up overdue balances, and correct mistakes with a recorded reason. Staff can work from the partner profile or the Receivables register.

Each receivable has its own optional service period. Staff can enter a monthly, quarterly, one-off, or other date range, and can post multiple distinct charges for the same period. For example, a staff member can post a charge on April 5 for service from January 1 through March 31, with payment due April 30. The service period describes coverage, the billing date identifies the bill, the posting timestamp records when staff posted it, and the due date drives overdue status.

Manual entry covers the first release. Charge calculation, recurring draft generation, invoice or statement generation, integration with accounting systems, and payment allocation across bills are follow-up decisions. A future calculator can submit the same draft fields and supply its own supporting detail once the client confirms the calculation and cutoff rules. Deployment dates describe placements. Confirm whether they can serve as billing evidence or whether the client uses a separate attendance or approval record. [Deployment design](2026-11-21-03-employee-deployment-management-design.md)

## Records and dates

| Record | Fields and rules |
|---|---|
| Receivable | Internal ID, partner ID, description, original amount, billing date, due date, optional service-period start and end, optional external billing reference, lifecycle state, and draft version. Record creator and posting actor and timestamps. Keep the partner fixed after creation and retain the posted fields as originally billed. |
| Payment | One posted receivable, positive amount, date received, optional external payment reference, recorded-by account, and recorded timestamp. Preserve the original payment after reversal. |
| Activity | Receivable ID, action, actor account, and timestamp. Include amounts, related payment IDs, and reasons where applicable. Record draft creation and edits, posting, discard, payment recording and reversal, adjustments, and voiding in the same transactions as their writes. Show history in chronological order with a stable tie-breaker. |

Reuse the existing partner ID. Show partner status in the selector and register. As a proposed first-release rule, staff can enter charges for inactive partners and continue collecting and correcting existing receivables after deactivation. This supports outstanding charges that staff enter during or after offboarding.

Use PHP for the first release, subject to client confirmation. Store amounts as exact fixed-precision decimals and send decimal strings in the API. Validate amount bounds and at most two fractional digits on the server. Use date-only values (`YYYY-MM-DD`) for the billing, due, service, and payment dates. Both service dates are required when specifying a period, and the start must be on or before the end. The due date must be on or after the billing date. The recorded payment date must be on or before the current Manila office date. The timestamp for each action is assigned by the server. An external reference is optional and may recur across related receivables or payments.

## Lifecycle and balances

| Action | Result |
|---|---|
| Create or edit a draft | Save the amount and terms for review. Drafts contribute zero to partner balances. |
| Post a draft | Make the charge collectible once and preserve its billed fields. Record the posting actor and time. |
| Discard a draft | Keep it in history as Discarded. Discarded drafts are terminal and have zero financial effect. |
| Record a payment | Apply a positive amount up to the current outstanding balance of one posted receivable. Reject zero, negative, or excess amounts. |
| Reverse a payment | Reverse the full amount of the selected payment once on a posted receivable. Require a reason. Recalculate the balance and record a replacement payment separately if needed. |
| Adjust a posted amount | Add a positive charge or subtract a positive credit, with a reason. A credit can bring the balance to zero and must preserve a net billed amount at least equal to net payments. Preserve each adjustment in history. |
| Void a posted receivable | Require a reason and a net paid amount of zero. Reverse any active payments before voiding. Retain the original charge and history. Voided receivables are terminal and contribute zero to balances. |

For a posted receivable, **net billed** equals original amount plus increases minus credits. **Net paid** is the sum of payments that have not been reversed. **Outstanding** equals net billed minus net paid. Derive settlement as Settled when outstanding is zero, Partially paid when both outstanding and net paid are positive, and Unpaid otherwise. A posted receivable is **overdue** when its outstanding balance is positive and the Manila office date is later than its due date. A charge due today becomes overdue the following office day. Derive these values from the records on reads and after writes.

Example. A ₱50,000 quarterly charge with a ₱20,000 payment has ₱30,000 outstanding. A ₱5,000 credit reduces the balance to ₱25,000. Reversing the payment restores the outstanding balance to ₱45,000 and leaves the payment and its reversal visible.

## Permissions

Every receivables route requires an authenticated session, `partner.view`, and `receivable.view`. Writes additionally require the action grant below. Apply these rules to the register, partner summary, drill-down and history, and direct API calls. Grant checks run before record lookup or balance validation. Partner access alone shows ordinary partner information. Employee and deployment grants are optional for this workflow.

| Grant | Role editor label | Capability |
|---|---|---|
| `receivable.view` | View receivables | Read receivable amounts, statuses, payments, history, and balances with `partner.view`. |
| `receivable.create` | Create receivable drafts | Start a manual draft. |
| `receivable.edit` | Edit or discard receivable drafts | Change or discard a draft. |
| `receivable.post` | Post receivables | Post an existing draft to the partner's balance. |
| `receivable.payment.record` | Record receivable payments | Apply a payment to one posted receivable. |
| `receivable.correct` | Correct posted receivables | Record adjustments, reverse payments, and void posted receivables. |

Add **Receivables** to the shared grant catalogue and role editor. The built-in Administrator gets all six grants in new installations and through an additive migration on existing installations. Leave other stored role grant sets as configured. Client administrators can assign the new grants to custom roles. A proposed starting split is view-only for readers, draft creation and editing for billing preparers, payment recording for collections staff, and posting and corrections for designated staff. A single role can hold several grants as needed. Each role assignment covers all partners in this office workspace. Confirm role assignments with the client before rollout.

## Screens and API

- **Receivables register**. Add a workspace destination with a paginated list. Show partner, reference or description, billing and due dates, amount, outstanding balance, and status. Filter by partner, status, and due date using separate controls. Sort by earliest due date with a stable ID tie-breaker. Mark posted rows with a positive outstanding balance and a due date before today as Past due.
- **Partner profile**. Show total outstanding and the overdue portion calculated across all of the partner's posted receivables. Link those amounts to Open and Open plus Before today, respectively. The **View receivables** link opens all statuses for that partner. Provide a link to create a draft when permitted. Load the summary separately from ordinary partner data and refresh it when returning to the profile after an update.
- **Receivable details**. Show the service period, billing date, posting time, due date, original and adjusted amounts, net paid, balance, and activity. Show actions according to the current lifecycle and grants. Present the resulting amount and partner before posting, and collect a reason for each correction.

### Register filters

| Filter | Behavior |
|---|---|
| Status | Default to All statuses. Staff can also select Open, Unpaid, Partially paid, Settled, Draft, Discarded, or Voided. Open includes posted receivables with positive outstanding balances. Unpaid, Partially paid, and Settled use the posted settlement rules. |
| Due date | Any date by default. Offer **Before today**, **Today or later**, and a custom **Due from** and **Due to** range. The presets use the current Manila office date. Either range boundary can be used on its own and both are inclusive. Enter the same date in both fields to find charges due on that date. |

Combine the selected partner, status, and due-date criteria. With **Open** selected, **Before today** shows past-due balances and **Today or later** shows upcoming balances, including charges due today. Staff can also select **Partially paid** and enter a custom range to see partially paid charges due in that period. Keep filter selections in the register URL and return to the first page when they change.

| Endpoint | Contract |
|---|---|
| `GET /api/receivables` | List rows in pages of 25 with optional `page`, `partnerId`, `status`, and due-date filters. Use `dueFrom` and `dueTo` for custom dates, or `dueWindow=before_today` or `dueWindow=today_or_later` for presets. |
| `GET /api/partners/:id/receivables/summary` | Return the partner's outstanding balance, overdue balance, and Manila office date. An existing partner with no posted balances returns zero totals. |
| `GET /api/receivables/:id` | Read a receivable with its payments and activity. |
| `POST /api/receivables` | Create a manual draft. |
| `PATCH /api/receivables/:id` | Edit the draft with its current version. |
| `POST /api/receivables/:id/post` and `POST /api/receivables/:id/discard` | Transition a draft using its current version. |
| `POST /api/receivables/:id/payments` | Record a payment. |
| `POST /api/receivables/:id/payments/:paymentId/reverse` | Reverse a payment belonging to this receivable. |
| `POST /api/receivables/:id/adjustments` and `POST /api/receivables/:id/void` | Adjust or void a posted charge. |

Draft writes accept the description, amount, billing and due dates, optional service dates, and optional billing reference. Create also requires the partner ID. Edit accepts changed fields and the draft version. Payment recording accepts the amount, date received, and optional payment reference. An adjustment accepts a charge or credit direction, a positive amount, and a reason. Reversal and void accept a reason. Return the affected record ID on writes so the UI can reload the current detail.

For register reads, `status` accepts `all`, `open`, `unpaid`, `partially_paid`, `settled`, `draft`, `discarded`, or `voided`. Default to `all` and page 1. Intersect the filters before sorting and paginating. Resolve the due-date preset with the same Manila office date used to mark past-due rows. Return `400` for invalid dates, a reversed range, an unrecognized filter value, or a preset submitted with a custom date boundary.

Use the existing API error envelope. Return `400` for invalid fields, `401` for an expired or missing session, `403` for a missing grant, `404` for a missing record or a payment outside the requested receivable, and `409` for a stale version, incompatible lifecycle, duplicate reversal, or amount that conflicts with the current balance. Keep responses and errors behind the authenticated, no-store API.

Serialize mutations for each receivable in a database transaction. Check the current version or balance under the lock before writing the receivable, payment and activity records. Each `POST` takes a persisted idempotency key scoped to the caller and endpoint, including the target record IDs. A retry with the same validated input returns the same successful result, and reuse of that key for different input returns `409`. Persist the key and result with the business write. Check permissions on every request, including retries. Use the draft version to detect stale `PATCH` requests and prevent posting edited terms from an older screen.

## Acceptance criteria

| Check | Pass condition |
|---|---|
| RCV-1 · Manual billing | Post monthly and quarterly drafts and two distinct charges for the same period. Each posted charge is counted once. Drafts and discarded drafts have zero effect. A stale edit or post leaves the newer draft intact. |
| RCV-2 · Collection | Apply partial and full payments and see updated register, detail, and partner totals. Reject overpayments, mismatched payments, and repeat reversals. Verify that inactive partners remain searchable and collectible. |
| RCV-3 · Corrections | Apply a credit and reverse a payment. Verify original charge and payment values, correction reasons, actors, timestamps, and the new balance. Reject a credit below net paid and a void while net paid is positive. After payment reversal and voiding, the balance is zero and history is available. |
| RCV-4 · Office date and register | Verify Due from and Due to separately and together, including exact-day matches, and combine a range with partner and status filters. Reject invalid or reversed ranges and presets combined with custom bounds. Verify a posted open item moves from Today or later to Before today after Manila midnight with a UTC host clock. A settled item within the date range appears under Settled. Verify filtering before pagination, stable order, empty partner totals, and agreement between the past-due open rows and the partner overdue aggregate. |
| RCV-5 · Access | Verify an unauthenticated caller, a partner-only user, a receivables reader, a draft preparer, a payment recorder, a poster, a corrector, and Administrator. Check direct routes and the UI. Existing Administrator records receive the new grants and custom roles retain their existing grants until assigned. |
| RCV-6 · Retry and concurrency | Retry submission after an ambiguous response. Verify one committed operation and one history entry. Concurrent payments, reversals, credits and voids preserve the balance rules. A failed transaction leaves financial records, history, and retry records consistent. |

## Client decisions still open

- Confirm the billable unit and source records, partner-specific rates or fixed fees, mixed arrangements, billing cadence, cutoff and due-date rules. Ask for a redacted example of how one bill was calculated and what was sent to the partner.
- Confirm who prepares, posts, collects, and makes corrections. Confirm PHP, how charges for inactive partners are handled, and whether the client needs an opening balance on rollout.
- Confirm how payments are recorded today, including one remittance covering multiple bills, advance payments and credits. Use the sample to decide what payment allocation or document workflow to design next.

[Implementation plan](../plans/2026-11-23-12-partner-receivables.md)
