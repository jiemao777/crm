CREATE TYPE "SampleFeeCreditStatus" AS ENUM ('PENDING', 'APPLIED', 'REJECTED', 'CANCELLED', 'REVERSED');

ALTER TABLE "sample" ADD COLUMN "feeAmount" DECIMAL(14,2),
    ADD COLUMN "feeCurrency" TEXT,
    ADD COLUMN "feeCreditEligible" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "feeVersion" INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT "sample_fee_configuration_check" CHECK (
        ("feeAmount" IS NULL AND "feeCurrency" IS NULL AND NOT "feeCreditEligible") OR
        ("feeAmount" IS NOT NULL AND "feeAmount" >= 0 AND "feeCurrency" IS NOT NULL AND "feeCurrency" ~ '^[A-Z]{3}$'
            AND (NOT "feeCreditEligible" OR "feeAmount" > 0))
    );

ALTER TABLE "receipt" ADD COLUMN "sampleId" TEXT,
    ADD COLUMN "sampleRequestKey" TEXT,
    ADD CONSTRAINT "receipt_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "sample"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "receipt_sampleRequestKey_key" ON "receipt"("sampleRequestKey");
CREATE INDEX "receipt_sampleId_receiptDate_idx" ON "receipt"("sampleId", "receiptDate");

CREATE TABLE "sampleFeeCreditRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sampleId" TEXT NOT NULL REFERENCES "sample"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "salesOrderId" TEXT NOT NULL REFERENCES "salesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "amount" DECIMAL(14,2) NOT NULL CHECK ("amount" > 0),
    "currency" TEXT NOT NULL,
    "status" "SampleFeeCreditStatus" NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "requestedById" TEXT NOT NULL,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "sampleFeeCreditRequest_salesOrderId_status_idx" ON "sampleFeeCreditRequest"("salesOrderId", "status");
CREATE INDEX "sampleFeeCreditRequest_sampleId_status_idx" ON "sampleFeeCreditRequest"("sampleId", "status");
CREATE INDEX "sampleFeeCreditRequest_status_createdAt_idx" ON "sampleFeeCreditRequest"("status", "createdAt");
CREATE UNIQUE INDEX "sampleFeeCreditRequest_order_sample_pending_key" ON "sampleFeeCreditRequest"("salesOrderId", "sampleId") WHERE "status" = 'PENDING';

ALTER TABLE "receiptAllocation" ADD COLUMN "sampleFeeCreditRequestId" TEXT,
    ADD COLUMN "reversedAt" TIMESTAMP(3),
    ADD COLUMN "reversedById" TEXT,
    ADD COLUMN "reverseReason" TEXT,
    ADD CONSTRAINT "receiptAllocation_sampleFeeCreditRequestId_fkey" FOREIGN KEY ("sampleFeeCreditRequestId") REFERENCES "sampleFeeCreditRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "receiptAllocation_sampleFeeCreditRequestId_idx" ON "receiptAllocation"("sampleFeeCreditRequestId");

CREATE FUNCTION "guardSampleReceiptDesignation"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."sampleId" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "sample" s WHERE s.id = NEW."sampleId" AND s."companyId" = NEW."companyId"
            AND s."feeCurrency" = NEW."currency"
    ) THEN
        RAISE EXCEPTION 'Sample receipts must belong to the same customer and fee currency' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "receipt_sample_designation_guard"
    AFTER INSERT OR UPDATE OF "sampleId", "companyId", "currency" ON "receipt"
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "guardSampleReceiptDesignation"();

CREATE FUNCTION "guardSampleReceiptAllocation"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    source_sample TEXT;
BEGIN
    SELECT "sampleId" INTO source_sample FROM "receipt" WHERE id = NEW."receiptId";
    IF source_sample IS NULL AND NEW."sampleFeeCreditRequestId" IS NULL THEN
        RETURN NEW;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM "sampleFeeCreditRequest" c
        JOIN "sample" s ON s.id = c."sampleId"
        JOIN "receipt" r ON r.id = NEW."receiptId"
        JOIN "salesOrder" o ON o.id = NEW."salesOrderId"
        WHERE c.id = NEW."sampleFeeCreditRequestId"
            AND c."sampleId" = source_sample AND c."salesOrderId" = o.id
            AND c."status" = 'PENDING' AND s."feeCreditEligible" AND s."archivedAt" IS NULL
            AND s."companyId" = r."companyId" AND c."currency" = r."currency"
            AND o."currency" = r."currency" AND o."approvalState" = 'APPROVED'
            AND o."status" NOT IN ('DRAFT', 'CANCELLED')
            AND NEW."orderAmount" = NEW."receiptAmount"
    ) THEN
        RAISE EXCEPTION 'Sample receipts require an eligible sample fee credit request' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "receiptAllocation_sample_guard" BEFORE INSERT ON "receiptAllocation"
    FOR EACH ROW EXECUTE FUNCTION "guardSampleReceiptAllocation"();
