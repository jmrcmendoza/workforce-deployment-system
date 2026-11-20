# Dashboard — design

**Status** Draft for review · 2026-11-21 · WDMS module 06  
**Source** [WDMS MVP Implementation Plan v1.0](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)  
**Working base** Local main checkout including in-progress files. Evidence below is from source inspection.  
**Depends on** Partner status, shared deployment classifier, reminder snapshot and dashboard permission. Use the source fixture before wiring the UI.

## Goal and staff workflow

The dashboard gives authorized users an office-date overview of workforce and partner deployments. All six measures must reconcile with the underlying records.

| Measure | Definition |
|---|---|
| Active employees | Employee records with Active status. |
| Active business partners | Partner records with Active status. |
| Active deployments | Deployments active today, including those approaching expiration. |
| Unassigned employees | Active employees who have no active deployment today. An upcoming placement alone leaves an employee unassigned today. |
| Assignments nearing expiration | Current expiring-soon results from the monitoring module. |
| Expired assignments | Current expired results from monitoring. Completed deployments are excluded. |

## Screen and API

Provide a permission-checked dashboard summary under `/api/dashboard`. Present the six counts and lists of nearing-expiry and expired deployments. Offer basic name/identifier search and partner or status filters on the corresponding result lists. Label filtered results separately from office-wide totals. Apply the role's approved scope consistently to counts and lists. When a role has aggregate-only access, suppress restricted detail. Display the monitoring check time beside expiry results so staff can recognize a missed run.

## Acceptance fixture

Given four active employees and one inactive employee, create two active partners and one inactive partner. Give two different active employees current placements, one of which is nearing expiration. Give the third active employee an upcoming placement and the fourth a past, uncompleted placement. After a successful reminder check, the six counts in table order must be **4, 2, 2, 2, 1, 1** for an administrator.

- Search for the employee in the expiring list and verify the row and count against monitoring. A filter that matches nothing shows an empty list.
- An empty dataset produces six zero counts for a fully authorized user. A failed or loading request must be distinguishable from a successful zero count.
- Open the dashboard as CEO and as a restricted custom user. Confirm the approved totals and permitted drill-downs, including direct requests to detail routes.

## Verified base and design decisions

Employee.status and Deployment dates support several counts. Active partner counts require the partner migration. The planned dashboard reads the monitoring module’s committed results. No dashboard endpoint was present in the inspected createApp.

Use one consistent database snapshot for all six totals and an explicit office date. Return the monitoring timestamp separately so users can identify lag. List filters affect matching rows while office totals keep their original scope.

## Scope and interfaces

| Requirement | Slice | Contract |
|---|---|---|
| DASH-1 | Reconcile six office totals with a fixed fixture | GET /api/dashboard returns activeEmployees, activePartners, activeDeployments, unassignedEmployees, expiring and expired plus asOf and checkedAt. |
| DASH-2 | Apply visibility to totals and named results | Dashboard summaries require dashboard.view. Reuse protected reminder/list APIs for named drill-downs. Filter by supported name, identifier, partner or status. |
| DASH-3 | Make missing, stale and empty results distinguishable | The screen shows six totals, searchable results, office date and last successful reminder check. |

For the proposed aggregate-only CEO role, dashboard.view permits all six office-level totals. Drill-downs reuse the source module grants. Expiry totals are nullable before the first successful run. All non-expiry counts are integers and asOf uses YYYY-MM-DD.

Example data for the summary response:

```json
{"activeEmployees":4,"activePartners":2,"activeDeployments":2,"unassignedEmployees":2,"expiring":1,"expired":1}
```

## Data flow and consistency

The session guard checks dashboard.view. A database read gathers master and deployment counts for one office date plus the reminder snapshot. The UI renders totals, date and last-success time. A drill-down performs a fresh permission check before reading names.

## Expected file changes

| Action at review | File | Responsibility |
|---|---|---|
| Proposed new path | `apps/api/src/dashboard.ts` | Reconcile six office totals with a fixed fixture; Apply visibility to totals and named results |
| Extend or verify | `apps/api/src/app.ts` | Reconcile six office totals with a fixed fixture; Apply visibility to totals and named results |
| Extend or verify | `packages/shared/index.ts` | Reconcile six office totals with a fixed fixture; Make missing, stale and empty results distinguishable |
| Proposed new path | `apps/api/src/expiration.ts` | Apply visibility to totals and named results |
| Proposed new path | `apps/web/src/Dashboard.tsx` | Make missing, stale and empty results distinguishable |
| Proposed new path | `apps/web/src/App.tsx` | Make missing, stale and empty results distinguishable |
| Proposed new path | `apps/api/tests/dashboard.test.ts` | Executable API and database regression checks |

## Errors and recovery

401 signed out; 403 dashboard grant missing or drill-down restricted. Treat a missing or stale monitoring snapshot explicitly; reporting zero would misrepresent it.

## Acceptance and regression cases

| Requirement | Fixture or action | Observable result |
|---|---|---|
| DASH-1 | Seed four active employees, one inactive, two active partners, one inactive, two active placements, one upcoming and one expired. Make one active placement expiring. | After reconciliation, the six counts in contract order are 4, 2, 2, 2, 1, 1. A future-only placement leaves its employee unassigned today. |
| DASH-2 | Read the same snapshot as admin, aggregate-only CEO and employee-only user. Search for one expiring employee, then request the named list directly as CEO. | A search does not change office totals. Aggregate-only reads disclose no names; a direct detail request returns 403. |
| DASH-3 | Visit during loading, after a successful empty run, before the first run and after a missed run. Verify the fully authorized fixed fixture in the browser. | A successful empty run shows six zeros. Missing expiry data shows unavailable, stale data shows the last check, and the populated fixture matches the API. |

## Open decision

Confirm which CEO business details may be opened. Proposed aggregate-only access permits totals, with named rows guarded independently.

[Companion implementation plan](../plans/2026-11-21-06-dashboard.md) · [Project scope and exclusions](../../mvp-plan.md)
