-- Remove retired defaults only when their grants still match and no account uses them.
DELETE FROM "Role" AS role
USING (VALUES
  ('viewer', ARRAY['employee.view', 'partner.view']),
  ('ceo', ARRAY['dashboard.view'])
) AS defaults(name, grants)
WHERE role.name = defaults.name
  AND role.grants @> defaults.grants
  AND role.grants <@ defaults.grants
  AND NOT EXISTS (
    SELECT 1 FROM "Account" WHERE "roleName" = role.name
  );
