BEGIN;
ALTER TABLE "productCatalogEntry" ADD COLUMN "categoryAttributes" JSONB NOT NULL DEFAULT '[]'::JSONB;
ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_categoryAttributes_fields" CHECK ("validProductCustomAttributes"("categoryAttributes"));
COMMIT;
