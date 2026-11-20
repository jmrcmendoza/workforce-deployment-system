# Authentication and role management — design

**Status** Draft for review · 2026-11-21 · WDMS module 05  
**Source** [WDMS MVP Implementation Plan v1.0](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)  
**Working base** Local main checkout including in-progress files. Evidence below is from source inspection.  
**Depends on** Day 1 session foundation can proceed first. Add module grants before those module routes are integrated. The four role templates and account editor can follow.

## Goal and staff workflow

Administrators manage application accounts and role groups. Users sign in and out, and the backend checks their current role before returning data or accepting a change.

## Initial roles

| Template | Intended access |
|---|---|
| Administrator | Manage all modules, accounts, roles and reminder settings. |
| Operations / HR | Maintain employees, partners and deployments. Proposed monitoring and dashboard read access supports daily operations. |
| Viewer | Read-only access to the modules granted to this group. |
| CEO | Read the dashboard and approved business information. Confirm the detail visible when opening a dashboard result. |

Seed four separate templates. Support additional groups and per-module grants for view, create, edit and manage/deactivate where the action applies. For example, dashboard is a read surface, staff status changes require manage on the relevant register, and reminder configuration requires manage on monitoring. Proposed MVP maps each account to one role. Confirm the initial matrix with the client.

## Workflow and API

Provide session login, current-user lookup and logout under `/api/session`. Provide protected account and role management under `/api/users` and `/api/roles`. An administrator creates or deactivates accounts, assigns a group and edits group grants. Keep stored credentials hashed and session credentials out of frontend configuration. Expire sessions and invalidate them on logout. Apply account and grant changes on the next protected request.

The backend denies anonymous requests and actions outside the user's grants. Apply checks to summaries and linked records as well as top-level routes. Reflect grants in navigation, forms and buttons. Permit CEO summary access independently of staff editing privileges. Broader security hardening follows the MVP.


## Verified base and design decisions

Role, Account and Session exist. signIn/currentUser filter grants through employeeGrants. account.ts currently bootstraps hr or viewer. Sessions already use hashed token digests, active-account checks, eight-hour expiry and an HTTP-only cookie.

Keep existing role names and account references. Use a shared catalogue of valid grants, one role per account and a single grant resolver for login and later requests. Scope decisions stay on the backend.

## Scope and interfaces

| Requirement | Slice | Contract |
|---|---|---|
| AUTH-1 | Expand grants without invalidating existing sessions or users | Existing POST/GET/DELETE /api/session shapes remain usable. Return validated current grants on each protected request. |
| AUTH-2 | Manage four templates and custom role groups | GET/POST /api/roles, PATCH /api/roles/:name, GET/POST /api/users and PATCH /api/users/:id. Only an administrator manages accounts and groups. |
| AUTH-3 | Deliver admin screens and permission-aware navigation | Account and role editors call the admin endpoints. Non-admin users receive their own effective grants through the session endpoint. |

Use employee.*, partner.* and deployment.* action strings from their module designs, monitoring.view/manage, dashboard.view and administration.manage. A seeded Administrator holds the complete catalogue. HR receives register and deployment management plus monitoring/dashboard reads. Viewer receives approved read grants. CEO initially has dashboard.view, with named-detail grants subject to approval. The server validates explicit grant names.

Example data for the module contract:

```json
{"name":"Employee reader","grants":["employee.view"]}
```

## Data flow and consistency

Login exchanges a verified password for an HTTP-only session cookie. A protected request resolves the cookie digest to the active account and its current role, then checks the action grant. Role edits become visible on the next request. Logout removes the session digest.

## Expected file changes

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

## Errors and recovery

400 invalid or unknown grant; 401 absent, expired or revoked session; 403 missing permission; 404 unknown account/role; 409 duplicate username or conflicting role name.

## Acceptance and regression cases

| Requirement | Fixture or action | Observable result |
|---|---|---|
| AUTH-1 | Give a session a valid partner grant, change the stored role, and replay the same request. Check login and later session reads yield the same grants. Replay a logged-out cookie. | New valid module grants survive resolution, revoked grants disappear on next request and logged-out sessions return 401. |
| AUTH-2 | Start with existing hr and viewer rows. Apply template initialization twice. Create a custom employee-read group; assign it to a user, deactivate the user, then inspect the previous session. | Four distinct templates exist, custom settings survive a second startup, assigned users have one role and disabled users receive 401. |
| AUTH-3 | Using HR, Viewer, CEO and a custom user, exercise register writes, dashboard reads, restricted identities and the direct role-edit endpoint. | A viewer cannot mutate deployments via UI or API. CEO totals can be granted independently of staff details. An admin can change a role and see the change take effect. |

## Open decision

Confirm CEO drill-down rights and the initial Viewer read scope. Proposed baseline lets the CEO see dashboard totals; employee identities require additional read grants.

[Companion implementation plan](../plans/2026-11-21-05-authentication-and-role-management.md) · [Project scope and exclusions](../../mvp-plan.md)
