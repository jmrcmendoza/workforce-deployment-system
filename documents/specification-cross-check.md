# Writing block coverage

The current plans follow the WDMS MVP Implementation Plan v1.0. This review maps planned work. Acceptance results will be recorded during implementation and UAT. [Source writing block](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)

| Writing block section | Coverage and verification |
|---|---|
| 1. Project overview | The [MVP plan](mvp-plan.md) records office scale, local access, CEO remote access and the delivery target. |
| 2. Employee management | The [employee spec](superpowers/specs/2026-11-21-01-employee-management-design.md) covers registration, search, edits, active/inactive status and partner history. |
| 2. Business partner management | The [partner spec](superpowers/specs/2026-11-21-02-business-partner-management-design.md) covers directory, contact edits, activation, deactivation and the assigned-employee roster. |
| 2. Employee deployment management | The [deployment spec](superpowers/specs/2026-11-21-03-employee-deployment-management-design.md) covers bookings, updates, extensions, four lifecycle statuses, preserved history and the provisional one-partner rule. |
| 2. Contract expiration monitoring | The [monitoring spec](superpowers/specs/2026-11-21-04-contract-expiration-monitoring-design.md) covers daily server-side checks, the configurable 14-day default and in-app results. |
| 2. Authentication and role management | The [role spec](superpowers/specs/2026-11-21-05-authentication-and-role-management-design.md) covers sign-in/out, four initial templates, custom roles, module actions and backend enforcement. |
| 2. Dashboard | The [dashboard spec](superpowers/specs/2026-11-21-06-dashboard-design.md) defines all six measures, search, filters and a reconciliation fixture. |
| 3–5. Architecture, roadmap and responsibilities | The [delivery plan](mvp-plan.md) covers the two apps, shared package, Prisma/PostgreSQL, Compose, day-by-day integration, review and QA ownership. |
| 6. Acceptance criteria | Module specs give workflow and authorization checks. The [shared acceptance plan](mvp-plan.md) covers Docker, backup/restore and client UAT. |
| 7–9. Exclusions, risks and completion | The [handover plan](mvp-plan.md) records scope boundaries, client infrastructure dependencies, release conditions and expected deliverables. |

## Differences that affect implementation

The earlier PDF-based plan used Knex, recalculated expiry on access and combined CEO and Viewer. The writing block specifies Prisma, daily server-side processing and separate CEO and Viewer templates. It also calls for active partner and unassigned employee counts. The previous Plus scope included CSV export and one clean CSV import. The writing block does not commit to either, so both are omitted from the three-day plan pending a business decision. Reconcile that difference with any existing client agreement.

The four deployment lifecycle states come from the writing block. Inclusive dates, explicit early completion, blocking deactivation while bookings remain, session role mapping and dashboard detail access are proposed implementation choices. Confirm these alongside the office time zone and reminder schedule before development.
