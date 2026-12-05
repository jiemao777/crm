ALTER TABLE "productCatalogEntry" ADD COLUMN "isBundle" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "productVariant_id_productId_organizationId_key" ON "productVariant"("id", "productId", "organizationId");
CREATE TABLE "productBundleItem" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "bundleId" TEXT NOT NULL,
  "childProductId" TEXT NOT NULL,
  "childVariantId" TEXT,
  "position" INTEGER NOT NULL,
  "productVersion" INTEGER NOT NULL,
  "variantVersion" INTEGER,
  "codeSnapshot" TEXT NOT NULL,
  "nameSnapshot" TEXT NOT NULL,
  "costPriceSnapshot" DECIMAL(18,6),
  "costCurrencySnapshot" VARCHAR(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "productBundleItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "productBundleItem_position_check" CHECK ("position" >= 0 AND "position" < 1000),
  CONSTRAINT "productBundleItem_versions_check" CHECK ("productVersion" > 0 AND (("childVariantId" IS NULL AND "variantVersion" IS NULL) OR ("childVariantId" IS NOT NULL AND "variantVersion" > 0))),
  CONSTRAINT "productBundleItem_self_check" CHECK ("bundleId" <> "childProductId"),
  CONSTRAINT "productBundleItem_cost_check" CHECK (("costPriceSnapshot" IS NULL AND "costCurrencySnapshot" IS NULL) OR ("costPriceSnapshot" IS NOT NULL AND "costPriceSnapshot" >= 0 AND "costPriceSnapshot" <> 'NaN'::numeric AND "costCurrencySnapshot" IS NOT NULL AND "costCurrencySnapshot" ~ '^[A-Z]{3}$')),
  CONSTRAINT "productBundleItem_parent_fkey" FOREIGN KEY ("bundleId", "organizationId") REFERENCES "productCatalogEntry"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "productBundleItem_child_fkey" FOREIGN KEY ("childProductId", "organizationId") REFERENCES "productCatalogEntry"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "productBundleItem_variant_fkey" FOREIGN KEY ("childVariantId", "childProductId", "organizationId") REFERENCES "productVariant"("id", "productId", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "productBundleItem_bundleId_position_key" ON "productBundleItem"("bundleId", "position");
CREATE UNIQUE INDEX "productBundleItem_plain_child_key" ON "productBundleItem"("bundleId", "childProductId") WHERE "childVariantId" IS NULL;
CREATE UNIQUE INDEX "productBundleItem_variant_child_key" ON "productBundleItem"("bundleId", "childProductId", "childVariantId") WHERE "childVariantId" IS NOT NULL;
CREATE INDEX "productBundleItem_childProductId_organizationId_idx" ON "productBundleItem"("childProductId", "organizationId");
CREATE INDEX "productBundleItem_childVariantId_childProductId_organizationId_idx" ON "productBundleItem"("childVariantId", "childProductId", "organizationId");
