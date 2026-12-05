ALTER TABLE "productCatalogEntry" ADD COLUMN "costPrice" DECIMAL(18,6), ADD COLUMN "costCurrency" VARCHAR(3);
ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_cost_check" CHECK (
  ("costPrice" IS NULL AND "costCurrency" IS NULL) OR
  ("costPrice" IS NOT NULL AND "costCurrency" IS NOT NULL AND "costPrice" >= 0 AND "costPrice" <> 'NaN'::numeric AND "costCurrency" ~ '^[A-Z]{3}$')
);
