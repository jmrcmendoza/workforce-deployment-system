# Employee management — design

**Status** Draft for review · 2026-11-21 · WDMS module 01  
**Source** [WDMS MVP Implementation Plan v1.0](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)  
**Working base** Local main checkout including in-progress files. Evidence below is from source inspection.  
**Depends on** Day 1 sessions and the existing employee schema. The history read can ship against the existing Deployment table before deployment entry screens.

## Goal and staff workflow

HR can register an employee, find the record later, change employment status and review partner assignments. An employee record and an application login have separate identifiers.

## Records and workflow

Store a stable internal key, employee identifier, name, contact details and employment status (Active or Inactive). Proposed required fields are the identifier, name and status. Preserve leading zeros in identifiers and enforce uniqueness across both statuses. Confirm the contact fields and any additional essential fields before migration.

The employee list supports search by identifier or name and a status filter. On the detail page, show current and previous partners with deployment dates when the user has deployment read access. Keep history when a name, contact detail or employment status changes. Inactive employees remain searchable and cannot be selected for a new deployment. Proposed policy blocks deactivation while a current or upcoming deployment remains. Reactivation restores eligibility.

## API and access

Under `/api/employees`, provide list, detail, create and edit operations. A status change requires the module's manage grant. Validate it on the backend even if status is supplied in an ordinary edit request. Read history from the deployment module using the employee key.


## Verified base and design decisions

Employee, fields, listEmployees, updateEmployee, assignmentHistory and createApp already implement the register in the API. The initial migration includes the employee eligibility trigger. The shared Employee and Assignment shapes already exist.

Keep the employee UUID stable across identifier edits. Retain the existing name, optional email/phone and string identifier. Additional fields need agreed inputs. Browser status and history controls must reflect separate grants.

## Scope and interfaces

| Requirement | Slice | Contract |
|---|---|---|
| EMP-1 | Register and find a named employee | POST /api/employees with identifier, name, status and optional email/phone returns 201. GET /api/employees?q=0017&status=Active returns a JSON array. |
| EMP-2 | Change employment status without losing history | PATCH /api/employees/:id/status accepts {status}. GET /api/employees/:id/deployments returns Assignment[]. |
| EMP-3 | Deliver the employee register through the browser | Signed-in staff can search, open details, submit changes and see the returned record or validation error. |

The register returns the existing Employee shape. Fields are id, identifier, name, email, phone and status. A history entry returns id, partner, start, end, completedOn and status. A missing contact serializes as null.

Example data for the module contract:

```json
{"identifier":"0017","name":"Alex Cruz","email":null,"phone":null,"status":"Active"}
```

## Data flow and consistency

The register sends a same-origin request with the session cookie. Hono resolves the account, checks the action grant and validates the payload. Employee writes return the saved row. The history tab performs its own authorized read and orders deployments by start date descending.

## Expected file changes

| Action at review | File | Responsibility |
|---|---|---|
| Extend or verify | `apps/api/src/employees.ts` | Register and find a named employee; Change employment status without losing history |
| Extend or verify | `apps/api/src/app.ts` | Register and find a named employee; Change employment status without losing history |
| Extend or verify | `packages/shared/index.ts` | Register and find a named employee; Deliver the employee register through the browser |
| Extend or verify | `apps/api/prisma/schema.prisma` | Change employment status without losing history |
| Proposed new path | `apps/web/src/Employees.tsx` | Deliver the employee register through the browser |
| Proposed new path | `apps/web/src/App.tsx` | Deliver the employee register through the browser |
| Proposed new path | `apps/api/tests/employees.test.ts` | Executable API and database regression checks |

## Errors and recovery

400 invalid input; 401 expired session; 403 missing grant; 404 missing employee; 409 duplicate identifier or unresolved deployment.

## Acceptance and regression cases

| Requirement | Fixture or action | Observable result |
|---|---|---|
| EMP-1 | Create 0017, search by surname and by ID, attempt the duplicate, then assert that only one row exists. Search literal % and _ separately. | 201, then 409 on duplicate. Searching 0017 returns a row whose identifier is exactly "0017". |
| EMP-2 | Seed an uncompleted future placement. Attempt deactivation and check the employee remains Active. Use a second employee with only a completed placement to verify deactivation, reactivation and history retention. | 409 for unresolved bookings; 403 for edit-only status changes; successful reactivation preserves links. |
| EMP-3 | As HR register 0017, edit the phone, filter Inactive and inspect history. Repeat with employee.view alone and navigate directly to the edit screen. | The saved record survives refresh; the restricted account can read the register and cannot change it. |

## Open decision

Should identifier comparisons ignore case? The existing unique index uses PostgreSQL text equality. Keep that behavior until the client chooses another policy.

[Companion implementation plan](../plans/2026-11-21-01-employee-management.md) · [Project scope and exclusions](../../mvp-plan.md)
