BEGIN;

CREATE TYPE "QuotationSourceType" AS ENUM ('CRM', 'EXCEL', 'WORD', 'EMAIL_TEXT');

ALTER TABLE quotation
  DROP CONSTRAINT "quotation_dealId_fkey",
  ALTER COLUMN "dealId" DROP NOT NULL,
  ADD COLUMN "companyId" TEXT,
  ADD COLUMN "sourceType" "QuotationSourceType" NOT NULL DEFAULT 'CRM',
  ADD COLUMN "exchangeRate" DECIMAL(14,4),
  ADD COLUMN "parentQuotationId" TEXT,
  ADD COLUMN "rootQuotationId" TEXT,
  ADD COLUMN "originalQuoteNumber" TEXT,
  ADD COLUMN "sourceDocumentId" TEXT,
  ADD COLUMN "sourceEmailMessageId" TEXT,
  ADD COLUMN "sourceSummary" TEXT,
  ADD COLUMN "revisionDiff" JSONB,
  ADD COLUMN "rowVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "createdById" TEXT;

UPDATE quotation q SET "companyId" = d."companyId", "rootQuotationId" = q.id FROM deal d WHERE d.id = q."dealId";

ALTER TABLE quotation
  ALTER COLUMN "companyId" SET NOT NULL,
  ADD FOREIGN KEY ("companyId") REFERENCES company(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD FOREIGN KEY ("dealId") REFERENCES deal(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD FOREIGN KEY ("parentQuotationId") REFERENCES quotation(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD FOREIGN KEY ("sourceDocumentId") REFERENCES "customerDocument"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD FOREIGN KEY ("sourceEmailMessageId") REFERENCES "emailMessage"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD FOREIGN KEY ("createdById") REFERENCES "user"(id) ON DELETE SET NULL ON UPDATE CASCADE;

DROP INDEX "quotation_dealId_version_key";
CREATE UNIQUE INDEX "quotation_dealId_version_key" ON quotation ("dealId", version) WHERE "dealId" IS NOT NULL;
CREATE UNIQUE INDEX "quotation_rootQuotationId_version_key" ON quotation ("rootQuotationId", version) WHERE "dealId" IS NULL;
CREATE INDEX "quotation_companyId_quotationDate_idx" ON quotation ("companyId", "quotationDate");
CREATE INDEX "quotation_rootQuotationId_idx" ON quotation ("rootQuotationId");
CREATE INDEX "quotation_parentQuotationId_idx" ON quotation ("parentQuotationId");
CREATE INDEX "quotation_sourceDocumentId_idx" ON quotation ("sourceDocumentId");
CREATE INDEX "quotation_sourceEmailMessageId_idx" ON quotation ("sourceEmailMessageId");
ALTER TABLE "quotationItem" ADD COLUMN "sourceLocation" JSONB, ADD COLUMN "previousSnapshot" JSONB;
CREATE INDEX "quotationItem_sku_idx" ON "quotationItem" USING GIN ("sku" gin_trgm_ops);
CREATE INDEX "quotationItem_productName_idx" ON "quotationItem" USING GIN ("productName" gin_trgm_ops);
CREATE INDEX "quotationItem_specification_idx" ON "quotationItem" USING GIN ("specification" gin_trgm_ops);
COMMIT;
