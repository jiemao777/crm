CREATE TABLE "orderExchangeRate" (
  "currency" VARCHAR(3) NOT NULL,
  "effectiveDate" DATE NOT NULL,
  "rate" DECIMAL(14,4) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "orderExchangeRate_pkey" PRIMARY KEY ("currency", "effectiveDate"),
  CONSTRAINT "orderExchangeRate_foreignCurrency_check" CHECK ("currency" ~ '^[A-Z]{3}$' AND "currency" <> 'CNY'),
  CONSTRAINT "orderExchangeRate_positiveRate_check" CHECK ("rate" > 0 AND "rate" <= 999999999),
  CONSTRAINT "orderExchangeRate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "orderExchangeRate_effectiveDate_currency_idx" ON "orderExchangeRate" ("effectiveDate" DESC, "currency");
CREATE INDEX "orderExchangeRate_updatedById_idx" ON "orderExchangeRate" ("updatedById");

CREATE TABLE "orderExchangeRateRule" (
  "id" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "orderExchangeRateRule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "orderExchangeRateRule_salesOrder_check" CHECK ("id" = 'sales-order')
);
