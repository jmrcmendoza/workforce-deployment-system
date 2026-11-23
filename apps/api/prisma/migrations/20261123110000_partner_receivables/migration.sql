BEGIN;

-- CreateEnum
CREATE TYPE "ReceivableState" AS ENUM ('Draft', 'Posted', 'Discarded', 'Voided');

-- CreateEnum
CREATE TYPE "ReceivableActivityKind" AS ENUM ('Created', 'Edited', 'Posted', 'Discarded', 'PaymentRecorded', 'PaymentReversed', 'Charge', 'Credit', 'Voided');

-- CreateTable
CREATE TABLE "Receivable" (
    "id" UUID NOT NULL,
    "partnerId" UUID NOT NULL,
    "description" VARCHAR(400) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "billingDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "serviceFrom" DATE,
    "serviceTo" DATE,
    "reference" VARCHAR(160),
    "state" "ReceivableState" NOT NULL DEFAULT 'Draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "postedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Receivable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivablePayment" (
    "id" UUID NOT NULL,
    "receivableId" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "receivedOn" DATE NOT NULL,
    "reference" VARCHAR(160),

    CONSTRAINT "ReceivablePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivableActivity" (
    "id" UUID NOT NULL,
    "receivableId" UUID NOT NULL,
    "kind" "ReceivableActivityKind" NOT NULL,
    "actorId" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "sequence" BIGSERIAL NOT NULL,
    "paymentId" UUID,
    "amount" DECIMAL(18,2),
    "reason" VARCHAR(1000),

    CONSTRAINT "ReceivableActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivableRequest" (
    "actorId" UUID NOT NULL,
    "endpoint" VARCHAR(160) NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "resultId" UUID,

    CONSTRAINT "ReceivableRequest_pkey" PRIMARY KEY ("actorId","endpoint","key")
);

-- CreateIndex
CREATE INDEX "Receivable_partnerId_dueDate_id_idx" ON "Receivable"("partnerId", "dueDate", "id");

-- CreateIndex
CREATE INDEX "Receivable_dueDate_id_idx" ON "Receivable"("dueDate", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReceivablePayment_receivableId_id_key" ON "ReceivablePayment"("receivableId", "id");

-- CreateIndex
CREATE INDEX "ReceivableActivity_receivableId_at_sequence_idx" ON "ReceivableActivity"("receivableId", "at", "sequence");

-- AddForeignKey
ALTER TABLE "Receivable" ADD CONSTRAINT "Receivable_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivablePayment" ADD CONSTRAINT "ReceivablePayment_receivableId_fkey" FOREIGN KEY ("receivableId") REFERENCES "Receivable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivableActivity" ADD CONSTRAINT "ReceivableActivity_receivableId_fkey" FOREIGN KEY ("receivableId") REFERENCES "Receivable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivableActivity" ADD CONSTRAINT "ReceivableActivity_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivableActivity" ADD CONSTRAINT "ReceivableActivity_receivableId_paymentId_fkey" FOREIGN KEY ("receivableId", "paymentId") REFERENCES "ReceivablePayment"("receivableId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivableRequest" ADD CONSTRAINT "ReceivableRequest_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Receivable"
    ADD CONSTRAINT "Receivable_positive_amount" CHECK (amount > 0 AND amount <> 'NaN'::numeric),
    ADD CONSTRAINT "Receivable_due_date_order" CHECK ("dueDate" >= "billingDate"),
    ADD CONSTRAINT "Receivable_service_period" CHECK (
        ("serviceFrom" IS NULL AND "serviceTo" IS NULL) OR
        ("serviceFrom" IS NOT NULL AND "serviceTo" IS NOT NULL AND "serviceFrom" <= "serviceTo")
    ),
    ADD CONSTRAINT "Receivable_valid_posting" CHECK ((state IN ('Posted', 'Voided')) = ("postedAt" IS NOT NULL)),
    ADD CONSTRAINT "Receivable_positive_version" CHECK (version > 0);

ALTER TABLE "ReceivablePayment"
    ADD CONSTRAINT "ReceivablePayment_positive_amount" CHECK (amount > 0 AND amount <> 'NaN'::numeric);

ALTER TABLE "ReceivableActivity"
    ADD CONSTRAINT "ReceivableActivity_payment_reference" CHECK ((kind IN ('PaymentRecorded', 'PaymentReversed')) = ("paymentId" IS NOT NULL)),
    ADD CONSTRAINT "ReceivableActivity_amount" CHECK (
        (kind IN ('PaymentRecorded', 'PaymentReversed', 'Charge', 'Credit')) = (amount IS NOT NULL)
        AND (amount IS NULL OR (amount > 0 AND amount <> 'NaN'::numeric))
    ),
    ADD CONSTRAINT "ReceivableActivity_correction_reason" CHECK (
        kind NOT IN ('PaymentReversed', 'Charge', 'Credit', 'Voided') OR
        (reason IS NOT NULL AND length(btrim(reason)) > 0)
    );

CREATE UNIQUE INDEX "ReceivableActivity_payment_event_key"
    ON "ReceivableActivity" ("paymentId", kind) WHERE "paymentId" IS NOT NULL;

WITH new_grants(grant_name, position) AS (
    SELECT * FROM unnest(ARRAY[
        'receivable.view', 'receivable.create', 'receivable.edit', 'receivable.post',
        'receivable.payment.record', 'receivable.correct'
    ]) WITH ORDINALITY
)
UPDATE "Role" AS role
SET grants = grants || ARRAY(
    SELECT grant_name FROM new_grants WHERE NOT (grant_name = ANY(role.grants)) ORDER BY position
)
WHERE name = 'administrator';

COMMIT;
