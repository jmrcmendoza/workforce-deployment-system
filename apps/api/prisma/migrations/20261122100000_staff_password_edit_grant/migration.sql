UPDATE "Role"
SET grants = array_append(grants, 'administration.password.edit')
WHERE name = 'administrator'
  AND NOT (grants @> ARRAY['administration.password.edit']::text[]);
