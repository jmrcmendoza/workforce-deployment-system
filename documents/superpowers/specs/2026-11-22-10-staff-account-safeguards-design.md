# Staff account safeguards and password editing

## Protect the built-in admin account

The built-in account is the account with the stored username `admin`, which matches the bootstrap command. In **Administration → Staff accounts**, show its assigned role and status and label the action cell **Protected account**. After validating the payload for `PATCH /api/users/:id`, reject requests that include `roleName` or `active: false` with `409`. Reject the whole request before changing any field or revoking sessions. Authorized account managers can restore an account deactivated before this change through the existing API with `active: true`.

The password endpoint returns `409` for `admin` even when the caller is an Administrator. Apply the protections using the target account’s stored username after resolving its ID. Other staff accounts, including those assigned to the Administrator role group, remain eligible for role reassignment, status updates, and password changes.

## Grant access to change staff passwords

Add `administration.password.edit` under **Administration**, labeled **Edit staff passwords**. Changing a password requires both this permission and `administration.manage`, which grants access to Staff accounts. Custom role groups can receive the new permission through the role editor.

The built-in Administrator role group (`administrator`) includes the permission on fresh installs and upgrades. In its role editor, show the permission checked and disabled. The role update API retains it when saving the group, including saves from older clients that omit it. A new migration adds the grant to existing Administrator rows without duplicating it. Other role groups receive it through explicit assignment.

## Change a staff password

Place **Change password** alongside **Edit** on eligible staff rows when the signed-in user has both grants. Open a dialog that identifies the target by username and starts with an empty **New password** field. The new password uses the existing 12–1024 character rule. On success, close the dialog, return focus to its trigger when the workspace stays open, and announce that the password changed. Use the existing sign-in flow if the operator changed their own password and their session was revoked. Keep validation feedback in the dialog and prevent duplicate submissions while the request is pending.

`PATCH /api/users/:id/password` accepts a JSON body containing only `password`. It returns `204` on success, `400` for an invalid ID or body, `401` for a missing or expired session, `403` for missing grants, `404` for an unknown account, and `409` for the protected `admin` account. The general account edit endpoint continues to validate its role and status payload separately.

Hash the replacement with the existing password hasher. Store the hash and delete the target’s sessions in one transaction. A sign-in that verified the old hash before the change must recheck the hash under the existing account lock before issuing a session. After the change, the new password works for an active account, the old password fails, and the target’s previous cookies return `401`. An inactive account stays inactive and can use the new password once reactivated.

Keep typed passwords in the form only. Clear them when the dialog closes and exclude credentials from API responses, errors, logs, and drafts. If the write response is lost, show that the change could not be confirmed and avoid automatic retries.

## Show or hide typed passwords

Use the same eye and eye-off toggle on sign-in, **Add staff account**, and **Change password**. Mask each field when it opens. Toggling the eye preserves the exact typed value and neither submits the form nor moves focus unexpectedly. Give the button an accessible **Show password** or **Hide password** name and associate it with its field. Preserve `current-password` autocomplete for sign-in and `new-password` for staff password fields, keyboard submission, and a touch target of at least 44 × 44 CSS px on compact layouts. A failed sign-in clears and masks its password field.

## Acceptance criteria

| Check | Pass condition |
| --- | --- |
| Built-in account | The `admin` row shows **Protected account** in place of edit and password actions. Direct role changes, deactivation, and password changes return `409` and leave the account and its sessions intact. An authorized API request can reactivate a previously inactive `admin` account. |
| Permissions | Administrator receives the grant on fresh and upgraded databases and retains it after a role edit. A custom role with both grants can change an eligible password. A role with only one of the grants receives `403`, including after revocation during an open dialog. |
| Staff password change | A successful change returns `204`, revokes only the target’s sessions, and preserves the target’s role and status. The previous password and cookies fail. The replacement password signs an active target in. A concurrent sign-in cannot leave an old-password session valid after the change. |
| Validation and errors | Reject an unknown target, an invalid payload, and passwords outside the length bounds. After rejection, the existing password and sessions still work for an active target. Errors and responses contain neither the entered password nor its hash. |
| Password visibility | On all three forms, the eye works by pointer, touch, and keyboard, preserves the typed value, has the expected accessible name, and triggers no submit. Reopening a dialog starts with an empty masked field. |

[Implementation plan](../plans/2026-11-22-10-staff-account-safeguards.md)
