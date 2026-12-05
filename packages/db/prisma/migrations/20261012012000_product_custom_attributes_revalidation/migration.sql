BEGIN;

ALTER TABLE "productCatalogEntry" DROP CONSTRAINT "productCatalogEntry_customAttributes_fields";
ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_customAttributes_fields" CHECK ("validProductCustomAttributes"("customAttributes"));

COMMIT;
