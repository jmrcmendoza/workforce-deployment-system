BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
LOCK TABLE "Deployment" IN ACCESS EXCLUSIVE MODE;
DO $$
DECLARE conflicts text;
BEGIN
  SELECT string_agg(a.id::text || ' / ' || b.id::text, ', ') INTO conflicts
  FROM "Deployment" a JOIN "Deployment" b ON a."employeeId" = b."employeeId" AND a.id < b.id
  AND daterange(a.start, coalesce(a."completedOn", a."end"), '[]') && daterange(b.start, coalesce(b."completedOn", b."end"), '[]');
  IF conflicts IS NOT NULL THEN
    RAISE EXCEPTION 'Resolve overlapping deployments before migration: %', conflicts;
  END IF;
END $$;
ALTER TABLE "Deployment" ADD COLUMN notes VARCHAR(4000);
ALTER TABLE "Deployment" ADD CONSTRAINT deployment_employee_period_exclusion
  EXCLUDE USING gist ("employeeId" WITH =, daterange(start, coalesce("completedOn", "end"), '[]') WITH &&);
UPDATE "Role" SET grants = ARRAY(SELECT DISTINCT g FROM unnest(grants || ARRAY['deployment.create','deployment.edit','deployment.manage']) g) WHERE name = 'hr';
COMMIT;
