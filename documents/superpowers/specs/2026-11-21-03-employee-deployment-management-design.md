# Employee deployment management — design

**Status** Draft for review · 2026-11-21 · WDMS module 03  
**Source** [WDMS MVP Implementation Plan v1.0](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)  
**Working base** Local main checkout including in-progress files. Evidence below is from source inspection.  
**Depends on** Employee and partner records, active-state checks and deployment grants. Publish the office-date and status functions for monitoring, rosters and dashboard.

## Goal and staff workflow

A deployment links one employee to one partner over a dated period. Staff can book a placement, update or extend it, and inspect current and historical assignments from either register.

## Lifecycle and rules

Store employee and partner keys, planned start and end dates, optional notes and completion details. Require active master records for a new booking. Proposed convention uses inclusive office dates: start and end may match. Reject an end before the start. Assume one partner per employee on a given date, pending client confirmation. Check future reservations and extensions as well as current deployments. Preserve the original record on conflict.

| Status | Proposed definition |
|---|---|
| Upcoming | The start date is after the office date. |
| Active | The office date is within the occupied period and the deployment has not been completed. |
| Completed | Staff explicitly recorded completion and the final occupied date has passed. Retain the planned dates and actual final day. |
| Expired | The planned end date passed without a recorded completion. |

Evaluate explicit completion before evaluating the planned end. Proposed completion workflow accepts a final occupied date within the planned period and before today. A placement through January 15 can be marked completed on January 16 and a new placement can begin January 16. Confirm early completion and transfer-day behavior with the client. Expiring soon is a monitoring flag on an active deployment. It does not replace its lifecycle status.

## API and integrity

Under `/api/deployments`, list and inspect records, create a booking, update dates or notes, and record completion. Scope list queries by employee, partner, date or status. Preserve historical links on transfer by creating a new deployment. Enforce non-overlap on occupied date ranges per employee in PostgreSQL through a Prisma migration. Validate eligibility and writes transactionally. Both permission failures and date conflicts must leave existing records intact.


## Verified base and design decisions

Deployment has date-only start/end/completedOn, foreign keys and employee eligibility checks. assignmentHistory already derives four statuses using Asia/Manila. The initial migration checks date order and completion bounds. It contains no employee date-range exclusion constraint.

Use one classifier with an injectable office date. Occupancy is inclusive from start through completedOn or end. Every creation and extension is checked by PostgreSQL, including concurrent requests. Transfers create a separate row.

## Scope and interfaces

| Requirement | Slice | Contract |
|---|---|---|
| DEP-1 | Classify and persist occupied periods | Deployment dates cross the API as YYYY-MM-DD. Status is Upcoming, Active, Completed or Expired. Expiring is a flag. |
| DEP-2 | Create, renew and complete through the protected API | POST /api/deployments accepts employeeId, partnerId, start, end and optional notes. PATCH /:id edits dates or notes. POST /:id/complete accepts completedOn. |
| DEP-3 | Expose both histories and the deployment form | GET /api/deployments accepts employeeId, partnerId, status and date filters. Employee and partner profiles read the same placement. |

Return id, employeeId, partnerId, start, end, completedOn, notes and status. Employee and partner keys are immutable after create. Proposed actions are deployment.view/create/edit/manage, with manage used for completion. Reads that disclose identities must check the approved linked-data grants.

Example data for the module contract:

```json
{"employeeId":"<employee UUID>","partnerId":"<partner UUID>","start":"2027-01-10","end":"2027-01-15"}
```

## Data flow and consistency

The form sends keys and date strings. The API validates permissions and dates, locks the master rows and writes the placement. The database enforces the final overlap check. Both profile histories read the committed placement. A conflicting renewal returns 409 while leaving the earlier end date visible.

## Expected file changes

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

## Errors and recovery

400 malformed date or reversed range; 403 missing grant; 404 missing party/deployment; 409 inactive party, overlapping period or attempted change to a completed placement.

## Acceptance and regression cases

| Requirement | Fixture or action | Observable result |
|---|---|---|
| DEP-1 | Fix today at January 16. Test end on January 15 vs January 16, completedOn January 15, and a January 17 start. Seed historical overlap and exercise migration preflight. | Four statuses match the fixture. Adjacent ranges are accepted. Overlapping dates for one employee are rejected. Existing records retain their planned end. |
| DEP-2 | Issue concurrent overlapping requests for the same employee at different partners; extend a booking into a future placement; complete early and allocate the following day. | One concurrent create returns 201 and the other 409. Failed extensions preserve dates. Completed history retains both end dates. |
| DEP-3 | Book a single day in the UI, verify both histories, then submit an overlap and attempt the same create as a Viewer. | The two profiles agree on dates/status; a rejected booking leaves history intact and Viewer writes return 403. |

## Open decision

One assignment per day, early completion and next-day transfers are proposed. Confirm whether a future booking can be cancelled before introducing a cancellation contract.

[Companion implementation plan](../plans/2026-11-21-03-employee-deployment-management.md) · [Project scope and exclusions](../../mvp-plan.md)
