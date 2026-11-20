BEGIN;

CREATE TYPE "ReminderKind" AS ENUM ('expiring', 'expired');

CREATE TABLE "ReminderSetting" (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  "leadDays" INTEGER NOT NULL DEFAULT 14 CHECK ("leadDays" >= 0)
);
INSERT INTO "ReminderSetting" DEFAULT VALUES;

CREATE TABLE "ReminderResult" (
  "deploymentId" UUID PRIMARY KEY REFERENCES "Deployment"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind "ReminderKind" NOT NULL,
  "end" DATE NOT NULL,
  "daysRemaining" INTEGER NOT NULL
);
CREATE INDEX "ReminderResult_kind_end_deploymentId_idx"
  ON "ReminderResult" (kind, "end", "deploymentId");

CREATE TABLE "ReminderRunState" (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  "officeDate" DATE NOT NULL,
  "checkedAt" TIMESTAMPTZ(3) NOT NULL
);

UPDATE "Role" SET grants = array_append(grants, 'monitoring.view')
WHERE name = 'hr' AND NOT ('monitoring.view' = ANY(grants));

COMMIT;
