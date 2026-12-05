CREATE TABLE "productCatalogEntry" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "normalizedCode" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "chineseName" TEXT NOT NULL DEFAULT '',
  "model" TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL DEFAULT '',
  "notes" TEXT NOT NULL DEFAULT '',
  "link" TEXT NOT NULL DEFAULT '',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "productCatalogEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "productCatalogEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "productCatalogEntry_code_valid" CHECK (length("code") BETWEEN 1 AND 100 AND "code" = btrim("code") AND "normalizedCode" = lower("code")),
  CONSTRAINT "productCatalogEntry_name_valid" CHECK (length(btrim("name")) BETWEEN 1 AND 500),
  CONSTRAINT "productCatalogEntry_fields_valid" CHECK (length("chineseName") <= 500 AND length("model") <= 500 AND length("description") <= 20000 AND length("notes") <= 20000 AND length("link") <= 2048),
  CONSTRAINT "productCatalogEntry_version_valid" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "productCatalogEntry_organizationId_normalizedCode_key" ON "productCatalogEntry"("organizationId", "normalizedCode");
CREATE INDEX "productCatalogEntry_organizationId_createdAt_id_idx" ON "productCatalogEntry"("organizationId", "createdAt", "id");
