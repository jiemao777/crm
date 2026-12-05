CREATE TYPE "CustomerDocumentSource" AS ENUM ('MANUAL', 'MAIL', 'SALES_ORDER');

ALTER TABLE "customerDocument"
ADD COLUMN "source" "CustomerDocumentSource" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN "sourceAttachmentId" TEXT,
ADD COLUMN "sourceOrderId" TEXT;

ALTER TABLE "customerDocument"
ADD CONSTRAINT "customerDocument_source_provenance_check" CHECK (
  ("source" = 'MANUAL' AND "sourceAttachmentId" IS NULL AND "sourceOrderId" IS NULL)
  OR (
    "source" = 'MAIL'
    AND "sourceAttachmentId" IS NOT NULL
    AND length("sourceAttachmentId") BETWEEN 1 AND 100
    AND "sourceAttachmentId" !~ '(^[[:space:]]|[[:space:]]$)'
    AND "sourceOrderId" IS NULL
  )
  OR (
    "source" = 'SALES_ORDER'
    AND "sourceOrderId" IS NOT NULL
    AND length("sourceOrderId") BETWEEN 1 AND 100
    AND "sourceOrderId" !~ '(^[[:space:]]|[[:space:]]$)'
    AND "sourceAttachmentId" IS NULL
  )
);

CREATE INDEX "customerDocument_companyId_source_status_createdAt_id_idx"
ON "customerDocument"("companyId", "source", "status", "createdAt", "id");
