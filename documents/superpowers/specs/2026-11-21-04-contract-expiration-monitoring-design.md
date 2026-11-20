# Contract expiration monitoring — design

**Status** Implemented locally · 2026-11-21 · WDMS module 04

**Source** [WDMS MVP Implementation Plan v1.0](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)  
**Working base** Local main checkout including in-progress files. Evidence below is from source inspection.  
**Depends on** Deployment lifecycle and office date, authenticated reads and administrative settings. Runs inside the backend service.

## Goal and staff workflow

The backend checks deployment end dates every day, including days when nobody opens the app. Authorized users see in-app lists for approaching and expired deployments.

## Rule and daily processing

The shared reminder lead time defaults to 14 calendar days. An authorized administrator may set it to a whole number from 0 through 2,147,483,647, the PostgreSQL integer limit. Each run uses one Asia/Manila office date.

| Condition | In-app result |
|---|---|
| Deployment is Active and days until planned end is between zero and the lead time, inclusive | Expiring soon |
| Deployment is Expired | Expired |
| Upcoming, Completed, or Active outside the window | Neither list |

The backend scheduler checks on startup and at midnight Asia/Manila. It retries a failed check after one minute. Each full reconciliation replaces the result set by deployment key and records the last successful office date and time in one transaction. A failed run preserves the previous result and timestamp. A booking, renewal or completion refreshes the affected result when the office date already has a snapshot and performs a full reconciliation when it needs one. A threshold change recomputes all results. Module 06 will use the same committed results and timestamp for the dashboard.

## API and interface

Provide protected reads for the expiring and expired lists and an admin setting for the lead time. Display the employee, partner, end date and days remaining or overdue to roles authorized for these summaries. Show empty, loading and stale-result states. Delivery is in-app only.


## Verified base and design decisions

Deployment contains end and completedOn. The inspected Prisma schema has no reminder settings, result table or last-success marker. server.ts is the backend entry point.

Use one global lead time and a daily reconciliation with a clock supplied by the caller. Store a unique result per deployment and a last-success marker. Serialize settings, relevant deployment changes and reconciliation so a late run cannot republish an older snapshot.

## Scope and interfaces

| Requirement | Slice | Contract |
|---|---|---|
| EXP-1 | Classify expiry using office calendar dates | An active placement with 0 through N days remaining is Expiring soon. Expired placements are Expired. Default N is 14. |
| EXP-2 | Publish one atomic result per deployment and recover missed runs | Proposed ReminderSetting, ReminderResult and ReminderRunState models store lead time, keyed rows and last successful office date/time. |
| EXP-3 | Expose the monitoring lists and settings | GET /api/reminders?kind=expiring|expired returns rows and checkedAt. GET/PATCH /api/settings/reminders returns or changes {leadDays}. |

A reminder response contains kind, checkedAt, officeDate, status and rows. Status is current, stale or unavailable. Each named row includes deploymentId, employee identifier and name, partner name, end date and signed daysRemaining. Settings use monitoring.manage. Named list access uses monitoring.view and the grants for the linked employee, partner and deployment details. The stock HR role can read the lists. The administrator bootstrap role can also manage the setting.

Example data for the module contract:

```json
{"leadDays":14}
```

## Data flow and consistency

The scheduler obtains the reconciliation lock, captures the office date and loads the threshold and placements. In one transaction it writes result rows and advances the success marker. The list reads the marker and rows from one consistent database snapshot. A rollback preserves the previous timestamp and rows.

## Expected file changes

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

## Errors and recovery

400 invalid lead time; 403 unauthorized settings or lists. An unsuccessful run keeps the last committed snapshot and its timestamp. An initial missing snapshot is an unavailable result.

## Acceptance and regression cases

| Requirement | Fixture or action | Observable result |
|---|---|---|
| EXP-1 | At January 1 test ends on December 31, January 1, January 15 and January 16. Include an upcoming placement and an explicitly completed one. Repeat at N=0. | At N=14 the four dates yield expired, expiring, expiring and no flag. Completed and upcoming placements stay out. |
| EXP-2 | Run twice on the same day, roll back a simulated failure midway, advance a day during downtime and restart. Overlap a renewal with an in-flight reconciliation. | Retries preserve unique rows. A failed run leaves its predecessor visible. Startup catches up without a browser and a renewal cannot leave an obsolete reminder. |
| EXP-3 | Change 14 to 7 and reload the list. Try a negative value and an unauthorized PATCH. Simulate a stale snapshot and one without a successful run. | The list reflects the new threshold, invalid settings return 400, and denied writes leave the previous value intact. |

[Companion implementation plan](../plans/2026-11-21-04-contract-expiration-monitoring.md) · [Project scope and exclusions](../../mvp-plan.md)
