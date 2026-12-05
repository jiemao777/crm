ALTER TABLE "salesOrder"
  ADD COLUMN "sourceQuotationRootId" TEXT,
  ADD COLUMN "sourceQuotationNumber" TEXT,
  ADD COLUMN "sourceQuotationVersion" INTEGER;

CREATE UNIQUE INDEX "salesOrder_active_quotation_chain_key"
  ON "salesOrder" ("sourceQuotationRootId")
  WHERE "sourceQuotationRootId" IS NOT NULL AND "status" <> 'CANCELLED';

ALTER TABLE "salesOrderItem" ADD COLUMN "position" INTEGER;
