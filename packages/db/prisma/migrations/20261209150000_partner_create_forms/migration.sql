ALTER TABLE "supplier" ADD COLUMN "advantages" TEXT, ADD COLUMN "salespersonId" TEXT REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "partnerNumber" ("kind" TEXT PRIMARY KEY, "value" DECIMAL(65,0) NOT NULL);
CREATE TABLE "partnerAttachment" (
  "id" TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL, "kind" TEXT NOT NULL, "name" TEXT NOT NULL,
  "documentType" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "storageKey" TEXT NOT NULL UNIQUE,
  "byteSize" BIGINT NOT NULL, "sha256" TEXT NOT NULL, "expiresAt" TIMESTAMP(3),
  "reviewId" TEXT UNIQUE REFERENCES "partnerReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "logisticsCompanyId" TEXT REFERENCES "logisticsCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "partnerAttachment_expiresAt_idx" ON "partnerAttachment"("expiresAt");
CREATE INDEX "partnerAttachment_logisticsCompanyId_idx" ON "partnerAttachment"("logisticsCompanyId");
