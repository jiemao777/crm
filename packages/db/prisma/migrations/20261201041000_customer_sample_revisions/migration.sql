BEGIN;

CREATE TYPE "SampleKind" AS ENUM ('STOCK', 'CUSTOM');
ALTER TABLE sample ADD COLUMN "companyId" TEXT;
UPDATE sample s SET "companyId" = d."companyId" FROM deal d WHERE s."dealId" = d.id;
ALTER TABLE sample
  DROP CONSTRAINT "sample_dealId_fkey",
  ALTER COLUMN "dealId" DROP NOT NULL,
  ALTER COLUMN "companyId" SET NOT NULL,
  ADD COLUMN kind "SampleKind" NOT NULL DEFAULT 'STOCK',
  ADD COLUMN "rowVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD CONSTRAINT "sample_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES company(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "sample_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES deal(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "sample_companyId_archivedAt_updatedAt_idx" ON sample ("companyId", "archivedAt", "updatedAt");

CREATE FUNCTION "sampleCustomerDefault"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."companyId" IS NULL AND NEW."dealId" IS NOT NULL THEN
    SELECT "companyId" INTO NEW."companyId" FROM deal WHERE id = NEW."dealId";
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "sample_insert_customer_default" BEFORE INSERT ON sample
  FOR EACH ROW EXECUTE FUNCTION "sampleCustomerDefault"();

CREATE TABLE "sampleRevision" (
  id TEXT PRIMARY KEY,
  "sampleId" TEXT NOT NULL REFERENCES sample(id) ON DELETE CASCADE ON UPDATE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  status "SampleStatus" NOT NULL DEFAULT 'REQUESTED',
  product TEXT NOT NULL,
  variant TEXT,
  quantity INTEGER NOT NULL,
  requirements TEXT,
  notes TEXT,
  "shipTo" TEXT,
  courier TEXT,
  "trackingNo" TEXT,
  "shippedAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "customerFeedback" TEXT,
  "feedbackDate" DATE,
  "confirmedAt" TIMESTAMP(3),
  "confirmedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "sampleRevision_sampleId_version_key" ON "sampleRevision" ("sampleId", version);
CREATE INDEX "sampleRevision_status_deliveredAt_idx" ON "sampleRevision" (status, "deliveredAt");
INSERT INTO "sampleRevision" (
  id, "sampleId", version, status, product, variant, quantity, notes, "shipTo", courier,
  "trackingNo", "shippedAt", "deliveredAt", "customerFeedback", "feedbackDate", "createdAt", "updatedAt"
)
SELECT 'sample-revision-' || id, id, 1, status, product, variant, quantity, notes, "shipTo", courier,
       "trackingNo", "shippedAt", "deliveredAt", "customerFeedback", "feedbackDate", "createdAt", "updatedAt"
FROM sample;

ALTER TABLE "sampleItem" ADD COLUMN "revisionId" TEXT;
UPDATE "sampleItem" SET "revisionId" = 'sample-revision-' || "sampleId";
ALTER TABLE "sampleItem" ADD CONSTRAINT "sampleItem_revisionId_fkey"
  FOREIGN KEY ("revisionId") REFERENCES "sampleRevision"(id) ON DELETE CASCADE ON UPDATE CASCADE;
DROP INDEX "sampleItem_sampleId_lineNo_key";
CREATE INDEX "sampleItem_sampleId_idx" ON "sampleItem" ("sampleId");
CREATE UNIQUE INDEX "sampleItem_revisionId_lineNo_key" ON "sampleItem" ("revisionId", "lineNo");

CREATE TABLE "sampleRevisionDocument" (
  "revisionId" TEXT NOT NULL REFERENCES "sampleRevision"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "documentId" TEXT NOT NULL REFERENCES "customerDocument"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("revisionId", "documentId")
);
CREATE INDEX "sampleRevisionDocument_documentId_idx" ON "sampleRevisionDocument" ("documentId");

CREATE TABLE "salesOrderSampleRevision" (
  "orderId" TEXT NOT NULL REFERENCES "salesOrder"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "revisionId" TEXT NOT NULL REFERENCES "sampleRevision"(id) ON DELETE NO ACTION ON UPDATE CASCADE,
  PRIMARY KEY ("orderId", "revisionId")
);
CREATE INDEX "salesOrderSampleRevision_revisionId_idx" ON "salesOrderSampleRevision" ("revisionId");

COMMIT;
