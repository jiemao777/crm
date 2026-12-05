ALTER TABLE "customerDocument" ADD COLUMN "archiveRequestId" TEXT;
CREATE UNIQUE INDEX "customerDocument_archiveRequestId_key" ON "customerDocument"("archiveRequestId");
ALTER TABLE "customerDocument" ADD CONSTRAINT "customerDocument_archive_request_check" CHECK (
  "archiveRequestId" IS NULL OR (
    "source" = 'MAIL' AND "archiveRequestId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  )
);
