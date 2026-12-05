ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_id_organizationId_key" UNIQUE ("id", "organizationId");
ALTER TABLE "productSpecification" ADD CONSTRAINT "productSpecification_id_organizationId_key" UNIQUE ("id", "organizationId");
ALTER TABLE "productSpecificationValue" ADD CONSTRAINT "productSpecificationValue_id_specificationId_key" UNIQUE ("id", "specificationId");
CREATE TABLE "productVariant" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "combinationKey" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "productVariant_position_check" CHECK ("position" BETWEEN 0 AND 999),
  CONSTRAINT "productVariant_version_check" CHECK ("version" > 0),
  CONSTRAINT "productVariant_key_check" CHECK (length("combinationKey") BETWEEN 1 AND 6400),
  CONSTRAINT "productVariant_id_organizationId_key" UNIQUE ("id", "organizationId"),
  CONSTRAINT "productVariant_productId_combinationKey_key" UNIQUE ("productId", "combinationKey"),
  CONSTRAINT "productVariant_productId_position_key" UNIQUE ("productId", "position"),
  CONSTRAINT "productVariant_productId_organizationId_fkey" FOREIGN KEY ("productId", "organizationId") REFERENCES "productCatalogEntry"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "productVariantSelection" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "specificationId" TEXT NOT NULL,
  "valueId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  CONSTRAINT "productVariantSelection_position_check" CHECK ("position" BETWEEN 0 AND 31),
  CONSTRAINT "productVariantSelection_variantId_specificationId_key" UNIQUE ("variantId", "specificationId"),
  CONSTRAINT "productVariantSelection_variantId_position_key" UNIQUE ("variantId", "position"),
  CONSTRAINT "productVariantSelection_variantId_organizationId_fkey" FOREIGN KEY ("variantId", "organizationId") REFERENCES "productVariant"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "productVariantSelection_specificationId_organizationId_fkey" FOREIGN KEY ("specificationId", "organizationId") REFERENCES "productSpecification"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "productVariantSelection_valueId_specificationId_fkey" FOREIGN KEY ("valueId", "specificationId") REFERENCES "productSpecificationValue"("id", "specificationId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "productVariantSelection_valueId_specificationId_idx" ON "productVariantSelection"("valueId", "specificationId");
