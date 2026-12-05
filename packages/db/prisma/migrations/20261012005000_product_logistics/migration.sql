ALTER TABLE "productCatalogEntry" ADD COLUMN "logistics" JSONB;

ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_logistics_object"
CHECK ("logistics" IS NULL OR jsonb_typeof("logistics") = 'object');
