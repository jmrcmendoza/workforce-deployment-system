CREATE TYPE "EmployeeStatus" AS ENUM ('Active', 'Inactive');
CREATE TABLE "Employee" (
  id UUID PRIMARY KEY,
  identifier VARCHAR(64) UNIQUE NOT NULL CHECK (btrim(identifier) <> ''),
  name VARCHAR(200) NOT NULL CHECK (btrim(name) <> ''),
  email VARCHAR(254),
  phone VARCHAR(40),
  status "EmployeeStatus" NOT NULL DEFAULT 'Active'
);
CREATE TABLE "Partner" (id UUID PRIMARY KEY, name VARCHAR(200) NOT NULL);
CREATE TABLE "Deployment" (
  id UUID PRIMARY KEY,
  "employeeId" UUID NOT NULL REFERENCES "Employee"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "partnerId" UUID NOT NULL REFERENCES "Partner"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  start DATE NOT NULL,
  "end" DATE NOT NULL CHECK ("end" >= start),
  "completedOn" DATE CHECK ("completedOn" BETWEEN start AND "end")
);
CREATE INDEX "Deployment_employeeId_end_idx" ON "Deployment" ("employeeId", "end");

-- Serialize bookings and extensions with the employee status transaction.
CREATE FUNCTION require_active_employee() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE employee_status "EmployeeStatus";
BEGIN
  SELECT status INTO employee_status FROM "Employee" WHERE id = NEW."employeeId" FOR UPDATE;
  IF employee_status = 'Inactive' THEN
    RAISE EXCEPTION 'Inactive employees cannot be booked' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER deployment_employee_eligibility
  BEFORE INSERT OR UPDATE OF "employeeId", start, "end" ON "Deployment"
  FOR EACH ROW EXECUTE FUNCTION require_active_employee();

CREATE TABLE "Role" (name TEXT PRIMARY KEY, grants TEXT[] NOT NULL);
CREATE TABLE "Account" (
  id UUID PRIMARY KEY, username TEXT UNIQUE NOT NULL, "passwordHash" TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE, "roleName" TEXT NOT NULL REFERENCES "Role"(name) ON UPDATE CASCADE
);
CREATE TABLE "Session" (
  digest TEXT PRIMARY KEY, "accountId" UUID NOT NULL REFERENCES "Account"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "expiresAt" TIMESTAMPTZ NOT NULL
);
