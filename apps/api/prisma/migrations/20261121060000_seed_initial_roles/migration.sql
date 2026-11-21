WITH defaults(name, grants) AS (VALUES
  ('administrator', ARRAY[
    'employee.view', 'employee.create', 'employee.edit', 'employee.manage',
    'partner.view', 'partner.create', 'partner.edit', 'partner.manage',
    'deployment.view', 'deployment.create', 'deployment.edit', 'deployment.manage',
    'monitoring.view', 'monitoring.manage', 'dashboard.view', 'administration.manage'
  ]),
  ('hr', ARRAY['employee.view', 'employee.create', 'employee.edit'])
), previous_hr(grants) AS (
  SELECT array_remove(array_remove(grants, 'monitoring.manage'), 'administration.manage')
  FROM defaults
  WHERE name = 'administrator'
)
INSERT INTO "Role" AS role (name, grants)
SELECT name, grants FROM defaults
ON CONFLICT (name) DO UPDATE SET grants = EXCLUDED.grants
-- Narrow the former stock HR group and preserve groups with customized grants.
WHERE role.name = 'hr'
  AND role.grants @> (SELECT grants FROM previous_hr)
  AND role.grants <@ (SELECT grants FROM previous_hr);
