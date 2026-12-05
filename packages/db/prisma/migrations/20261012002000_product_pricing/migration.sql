CREATE TABLE "productPricing" (
  "productId" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "minimumOrderQuantity" DECIMAL(18,6),
  "amount" DECIMAL(18,6),
  "minimum" DECIMAL(18,6),
  "maximum" DECIMAL(18,6),
  CONSTRAINT "productPricing_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "productPricing_quantity_check" CHECK ("minimumOrderQuantity" IS NULL OR ("minimumOrderQuantity" > 0 AND "minimumOrderQuantity" <> 'NaN'::numeric)),
  CONSTRAINT "productPricing_amount_check" CHECK ("amount" IS NULL OR ("amount" >= 0 AND "amount" <> 'NaN'::numeric)),
  CONSTRAINT "productPricing_minimum_check" CHECK ("minimum" IS NULL OR ("minimum" >= 0 AND "minimum" <> 'NaN'::numeric)),
  CONSTRAINT "productPricing_maximum_check" CHECK ("maximum" IS NULL OR ("maximum" >= 0 AND "maximum" <> 'NaN'::numeric)),
  CONSTRAINT "productPricing_mode_check" CHECK (
    ("mode" = 'fixed' AND "amount" IS NOT NULL AND "minimum" IS NULL AND "maximum" IS NULL) OR
    ("mode" = 'range' AND "amount" IS NULL AND "minimum" IS NOT NULL AND "maximum" IS NOT NULL AND "minimum" <= "maximum") OR
    ("mode" = 'tiered' AND "amount" IS NULL AND "minimum" IS NULL AND "maximum" IS NULL)
  ),
  CONSTRAINT "productPricing_product_scope_fkey" FOREIGN KEY ("productId", "organizationId") REFERENCES "productCatalogEntry"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "productPricing_productId_organizationId_key" ON "productPricing"("productId", "organizationId");
CREATE TABLE "productPriceTier" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "minimumQuantity" DECIMAL(18,6) NOT NULL,
  "amount" DECIMAL(18,6) NOT NULL,
  CONSTRAINT "productPriceTier_position_check" CHECK ("position" >= 0 AND "position" < 100),
  CONSTRAINT "productPriceTier_quantity_check" CHECK ("minimumQuantity" > 0 AND "minimumQuantity" <> 'NaN'::numeric),
  CONSTRAINT "productPriceTier_amount_check" CHECK ("amount" >= 0 AND "amount" <> 'NaN'::numeric),
  CONSTRAINT "productPriceTier_pricing_scope_fkey" FOREIGN KEY ("productId", "organizationId") REFERENCES "productPricing"("productId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "productPriceTier_productId_position_key" ON "productPriceTier"("productId", "position");
CREATE UNIQUE INDEX "productPriceTier_productId_minimumQuantity_key" ON "productPriceTier"("productId", "minimumQuantity");
