BEGIN;

CREATE TYPE "CustomerPoolEntryMethod" AS ENUM ('MANUAL', 'RULE', 'WORKFLOW', 'CUSTOMER_CONNECT');

ALTER TABLE "company" ADD COLUMN "poolEntryMethod" "CustomerPoolEntryMethod";

CREATE INDEX "company_poolState_poolEntryMethod_idx" ON "company"("poolState", "poolEntryMethod");

COMMIT;
