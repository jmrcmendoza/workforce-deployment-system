# Business partner management — design

**Status** Draft for review · 2026-11-21 · WDMS module 02  
**Source** [WDMS MVP Implementation Plan v1.0](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)  
**Working base** Local main checkout including in-progress files. Evidence below is from source inspection.  
**Depends on** The shared session guard and grant catalogue. Roster integration consumes the date classification from employee deployment management.

## Goal and staff workflow

Operations staff maintain each partner and can see which employees are deployed there today.

## Records and workflow

Use a stable partner key, display name and Active or Inactive status. Confirm whether the client uses a business code and which contact person, phone or email fields to keep. The directory supports search by name and filtering by status. Edits preserve links to earlier deployments.

A partner detail shows its current roster with employee identifier, name and deployment dates for authorized readers. Include active placements approaching expiration. Future, completed and expired placements are outside the current roster. Inactive partners remain available for historical lookups. Proposed policy blocks deactivation while current or upcoming placements remain.

## API and access

Provide list, detail, create and edit under `/api/partners`. Protect activation and deactivation with manage permission. Resolve the current roster from the shared deployment query with a partner filter. The roster needs permission to read deployment and employee information as well as partner details.


## Verified base and design decisions

Partner already has id, name and deployments in schema.prisma. Employee history reads partner.name. The initial SQL contains an employee eligibility trigger. The partner model needs its own status and agreed contact fields.

Backfill existing partners as Active and retain every UUID. Contact fields are proposed as optional. A proposed partner status guard uses the same locking order as booking.

## Scope and interfaces

| Requirement | Slice | Contract |
|---|---|---|
| PAR-1 | Extend existing partner rows and expose the directory | GET/POST /api/partners and GET/PATCH /api/partners/:id expose id, name, status and agreed contacts. List supports q and status. |
| PAR-2 | Serialize a status change against a booking | PATCH /api/partners/:id/status requires partner.manage. A partner with a current or upcoming deployment stays active. |
| PAR-3 | Display the current roster and permission-aware partner screen | GET /api/partners/:id/deployments?status=Active returns current employee identities and dates. The directory and detail screen use the partner APIs. |

Proposed partner fields are id, name, status, contactName, phone and email. On creation supply name, and default status to Active. Existing rows receive Active and nullable contacts. Restrict partner.create/edit/manage independently. Named roster reads require partner.view, employee.view and deployment.view.

Example data for the module contract:

```json
{"name":"North Office","status":"Active"}
```

## Data flow and consistency

The profile first reads partner fields, then requests a roster if permitted. The roster query joins employee identities only after all three read checks. A status mutation rechecks outstanding deployments under the partner lock before persisting the change.

## Expected file changes

| Action at review | File | Responsibility |
|---|---|---|
| Extend or verify | `apps/api/prisma/schema.prisma` | Extend existing partner rows and expose the directory |
| Proposed new path | `apps/api/prisma/migrations/<new>/migration.sql` | Extend existing partner rows and expose the directory; Serialize a status change against a booking |
| Proposed new path | `apps/api/src/partners.ts` | Extend existing partner rows and expose the directory; Serialize a status change against a booking; Display the current roster and permission-aware partner screen |
| Extend or verify | `apps/api/src/app.ts` | Extend existing partner rows and expose the directory; Serialize a status change against a booking; Display the current roster and permission-aware partner screen |
| Extend or verify | `packages/shared/index.ts` | Extend existing partner rows and expose the directory |
| Proposed new path | `apps/web/src/Partners.tsx` | Display the current roster and permission-aware partner screen |
| Proposed new path | `apps/web/src/App.tsx` | Display the current roster and permission-aware partner screen |
| Proposed new path | `apps/api/tests/partners.test.ts` | Executable API and database regression checks |

## Errors and recovery

400 invalid name, status or ID; 401 anonymous; 403 insufficient partner or roster access; 404 missing partner; 409 unresolved deployments.

## Acceptance and regression cases

| Requirement | Fixture or action | Observable result |
|---|---|---|
| PAR-1 | Migrate a database containing a partner referenced by employee history. Check that its UUID survives, its status becomes Active, and a newly created partner can be found by name. | The historical link resolves, the POST returns 201 and the filtered directory matches both active and inactive fixtures as requested. |
| PAR-2 | Race deactivation with insertion of a future placement for the same active partner. Also attempt a status write via the general edit route with partner.edit alone. | The resulting data never contains an inactive partner with an outstanding placement. Edit permission alone returns 403. |
| PAR-3 | Seed current, expiring, upcoming and expired placements. Compare roster membership, then open the partner as a user with only partner.view. | Two current employees appear, including the expiring one. A partner-only user sees the profile and receives 403 on the roster. |

## Open decision

Confirm whether the client needs a unique partner business code. Keep UUIDs as references and do not retroactively require a code for existing records.

[Companion implementation plan](../plans/2026-11-21-02-business-partner-management.md) · [Project scope and exclusions](../../mvp-plan.md)
