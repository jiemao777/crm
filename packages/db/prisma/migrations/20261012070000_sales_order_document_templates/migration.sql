CREATE TABLE "salesOrderDocumentTemplate" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "salesOrderDocumentTemplate_version_check" CHECK ("version" > 0)
);
CREATE TABLE "salesOrderDocumentTemplateVersion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "templateId" TEXT NOT NULL REFERENCES "salesOrderDocumentTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "version" INTEGER NOT NULL,
  "filename" TEXT NOT NULL,
  "content" BYTEA NOT NULL,
  "sha256" TEXT NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "bindings" JSONB NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "salesOrderDocumentTemplateVersion_asset_check" CHECK (
    "version" > 0 AND "byteSize" > 0 AND "byteSize" <= 10485760
    AND octet_length("content") = "byteSize"
    AND "sha256" ~ '^[0-9a-f]{64}$'
    AND "filename" ~* '\.xlsx$'
    AND jsonb_typeof("bindings") = 'object'
  )
);
CREATE TABLE "salesOrderDocumentGeneration" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "requestId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "generatedById" TEXT NOT NULL,
  "templateVersionId" TEXT NOT NULL REFERENCES "salesOrderDocumentTemplateVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "snapshot" JSONB NOT NULL,
  "snapshotSha256" TEXT NOT NULL,
  "format" TEXT NOT NULL,
  "documentId" TEXT REFERENCES "customerDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "salesOrderDocumentGeneration_snapshot_check" CHECK (
    "requestId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND "snapshotSha256" ~ '^[0-9a-f]{64}$'
    AND "format" IN ('XLSX', 'PDF')
    AND jsonb_typeof("snapshot") = 'object'
  )
);
CREATE INDEX "salesOrderDocumentTemplate_ownerId_deletedAt_updatedAt_idx" ON "salesOrderDocumentTemplate"("ownerId", "deletedAt", "updatedAt");
CREATE UNIQUE INDEX "salesOrderDocumentTemplateVersion_templateId_version_key" ON "salesOrderDocumentTemplateVersion"("templateId", "version");
CREATE UNIQUE INDEX "salesOrderDocumentGeneration_requestId_key" ON "salesOrderDocumentGeneration"("requestId");
CREATE UNIQUE INDEX "salesOrderDocumentGeneration_documentId_key" ON "salesOrderDocumentGeneration"("documentId");
CREATE INDEX "salesOrderDocumentGeneration_companyId_orderId_createdAt_idx" ON "salesOrderDocumentGeneration"("companyId", "orderId", "createdAt");
