-- Upgrade the previous Administrator and HR defaults while preserving customized roles.
WITH previous_catalogue(grants) AS (VALUES (ARRAY[
  'employee.view', 'employee.create', 'employee.edit', 'employee.manage',
  'partner.view', 'partner.create', 'partner.edit', 'partner.manage',
  'deployment.view', 'deployment.create', 'deployment.edit', 'deployment.manage',
  'monitoring.view', 'monitoring.manage'
]::text[])), defaults(name, old_grants, new_grants) AS (
  SELECT 'administrator', grants, ARRAY['dashboard.view', 'administration.manage']::text[] FROM previous_catalogue
  UNION ALL
  SELECT 'hr', array_remove(grants, 'monitoring.manage'), ARRAY['dashboard.view']::text[] FROM previous_catalogue
)
UPDATE "Role" AS role
SET grants = role.grants || defaults.new_grants
FROM defaults
WHERE role.name = defaults.name
  AND role.grants @> defaults.old_grants
  AND role.grants <@ defaults.old_grants;
