BEGIN;

CREATE TYPE "PartnerStatus" AS ENUM ('Active', 'Inactive');
ALTER TABLE "Partner"
  ADD COLUMN status "PartnerStatus" NOT NULL DEFAULT 'Active',
  ADD COLUMN "contactName" VARCHAR(200),
  ADD COLUMN phone VARCHAR(40),
  ADD COLUMN email VARCHAR(254);
CREATE INDEX "Deployment_partnerId_end_idx" ON "Deployment" ("partnerId", "end");

-- Every booking locks employee before partner, including partner transfers and
-- completion changes. Preserve the employee eligibility behavior of older triggers.
CREATE OR REPLACE FUNCTION require_active_employee() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE employee_status "EmployeeStatus";
DECLARE partner_status "PartnerStatus";
BEGIN
  SELECT status INTO employee_status FROM "Employee" WHERE id = NEW."employeeId" FOR UPDATE;
  IF employee_status = 'Inactive' THEN
    RAISE EXCEPTION 'Inactive employees cannot be booked' USING ERRCODE = '23514';
  END IF;
  SELECT status INTO partner_status FROM "Partner" WHERE id = NEW."partnerId" FOR UPDATE;
  IF partner_status = 'Inactive' THEN
    RAISE EXCEPTION 'Inactive partners cannot be booked' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER deployment_employee_eligibility ON "Deployment";
CREATE TRIGGER deployment_employee_eligibility
  BEFORE INSERT OR UPDATE OF "employeeId", "partnerId", start, "end" ON "Deployment"
  FOR EACH ROW EXECUTE FUNCTION require_active_employee();

-- Extend the stock role templates without replacing their existing grants.
UPDATE "Role"
SET grants = ARRAY(SELECT DISTINCT grant_name FROM unnest(grants || additions) AS grant_name ORDER BY grant_name)
FROM (VALUES
  ('hr', ARRAY['partner.view', 'partner.create', 'partner.edit', 'partner.manage']),
  ('viewer', ARRAY['partner.view'])
) AS partner_grants(role_name, additions)
WHERE name = role_name;

COMMIT;
