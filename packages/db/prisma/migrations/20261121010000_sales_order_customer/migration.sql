BEGIN;

ALTER TABLE "salesOrder" ADD COLUMN "companyId" TEXT;

UPDATE "salesOrder" AS sales_order
SET "companyId" = deal."companyId"
FROM "deal" AS deal
WHERE sales_order."dealId" = deal."id";

ALTER TABLE "salesOrder"
    ALTER COLUMN "companyId" SET NOT NULL,
    ALTER COLUMN "dealId" DROP NOT NULL,
    DROP CONSTRAINT "salesOrder_dealId_fkey";

CREATE UNIQUE INDEX "deal_id_companyId_key" ON "deal"("id", "companyId");
CREATE INDEX "salesOrder_companyId_idx" ON "salesOrder"("companyId");

ALTER TABLE "salesOrder"
    ADD CONSTRAINT "salesOrder_companyId_fkey"
        FOREIGN KEY ("companyId") REFERENCES "company"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "salesOrder_dealId_companyId_fkey"
        FOREIGN KEY ("dealId", "companyId") REFERENCES "deal"("id", "companyId")
        ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
