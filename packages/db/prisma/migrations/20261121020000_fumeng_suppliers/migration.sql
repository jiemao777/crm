CREATE TYPE "LegacySource" AS ENUM ('FUMENG');

CREATE TABLE "supplier" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "normalizedCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT,
    "legalName" TEXT,
    "countryCode" TEXT,
    "province" TEXT,
    "city" TEXT,
    "address" TEXT,
    "website" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "whatsapp" TEXT,
    "status" TEXT NOT NULL DEFAULT 'lead',
    "defaultCurrency" TEXT,
    "paymentTerms" TEXT,
    "paymentNetDays" INTEGER,
    "incoterm" TEXT,
    "productScope" TEXT,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "legacySource" "LegacySource",
    "legacySourceId" TEXT,
    "legacyData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplier_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "supplierContact" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" TEXT,
    "department" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "mobile" TEXT,
    "whatsapp" TEXT,
    "fax" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "legacySource" "LegacySource",
    "legacySourceId" TEXT,
    "legacyData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplierContact_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "supplierBankAccount" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "holder" TEXT,
    "bankName" TEXT NOT NULL,
    "bankNameEn" TEXT,
    "bankAddress" TEXT,
    "bankPhone" TEXT,
    "swiftCode" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "legacySource" "LegacySource",
    "legacySourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplierBankAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "supplierProduct" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "supplierProductName" TEXT,
    "supplierSku" TEXT,
    "moq" DECIMAL(18,4),
    "moqUnit" TEXT,
    "leadTimeDays" INTEGER,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "legacySource" "LegacySource",
    "legacySourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplierProduct_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "supplierProductPrice" (
    "id" TEXT NOT NULL,
    "supplierProductId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "unitPrice" DECIMAL(18,6) NOT NULL,
    "priceUnit" TEXT NOT NULL,
    "moq" DECIMAL(18,4),
    "incoterm" TEXT,
    "quoteDate" DATE NOT NULL,
    "validUntil" DATE,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "legacySource" "LegacySource",
    "legacySourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplierProductPrice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "supplierDocument" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "mimeType" TEXT,
    "storageKey" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "legacySource" "LegacySource",
    "legacySourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplierDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "supplier_normalizedCode_key" ON "supplier"("normalizedCode");

CREATE INDEX "supplier_status_legacySource_idx" ON "supplier"("status", "legacySource");

CREATE UNIQUE INDEX "supplier_legacySource_legacySourceId_key" ON "supplier"("legacySource", "legacySourceId");

CREATE INDEX "supplierContact_supplierId_isPrimary_name_idx" ON "supplierContact"("supplierId", "isPrimary", "name");

CREATE UNIQUE INDEX "supplierContact_legacySource_legacySourceId_key" ON "supplierContact"("legacySource", "legacySourceId");

CREATE INDEX "supplierBankAccount_supplierId_isDefault_bankName_idx" ON "supplierBankAccount"("supplierId", "isDefault", "bankName");

CREATE UNIQUE INDEX "supplierBankAccount_legacySource_legacySourceId_key" ON "supplierBankAccount"("legacySource", "legacySourceId");

CREATE INDEX "supplierProduct_productId_idx" ON "supplierProduct"("productId");

CREATE UNIQUE INDEX "supplierProduct_supplierId_productId_key" ON "supplierProduct"("supplierId", "productId");

CREATE UNIQUE INDEX "supplierProduct_legacySource_legacySourceId_key" ON "supplierProduct"("legacySource", "legacySourceId");

CREATE INDEX "supplierProductPrice_supplierProductId_quoteDate_createdAt__idx" ON "supplierProductPrice"("supplierProductId", "quoteDate", "createdAt", "id");

CREATE UNIQUE INDEX "supplierProductPrice_legacySource_legacySourceId_key" ON "supplierProductPrice"("legacySource", "legacySourceId");

CREATE UNIQUE INDEX "supplierDocument_storageKey_key" ON "supplierDocument"("storageKey");

CREATE INDEX "supplierDocument_supplierId_createdAt_idx" ON "supplierDocument"("supplierId", "createdAt");

CREATE UNIQUE INDEX "supplierDocument_legacySource_legacySourceId_key" ON "supplierDocument"("legacySource", "legacySourceId");

ALTER TABLE "supplierContact" ADD CONSTRAINT "supplierContact_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplierBankAccount" ADD CONSTRAINT "supplierBankAccount_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplierProduct" ADD CONSTRAINT "supplierProduct_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplierProduct" ADD CONSTRAINT "supplierProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "productCatalogEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplierProductPrice" ADD CONSTRAINT "supplierProductPrice_supplierProductId_fkey" FOREIGN KEY ("supplierProductId") REFERENCES "supplierProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplierDocument" ADD CONSTRAINT "supplierDocument_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplier" ADD CONSTRAINT "supplier_legacy_pair" CHECK (("legacySource" IS NULL) = ("legacySourceId" IS NULL));
ALTER TABLE "supplierContact" ADD CONSTRAINT "supplierContact_legacy_pair" CHECK (("legacySource" IS NULL) = ("legacySourceId" IS NULL));
ALTER TABLE "supplierBankAccount" ADD CONSTRAINT "supplierBankAccount_legacy_pair" CHECK (("legacySource" IS NULL) = ("legacySourceId" IS NULL));
ALTER TABLE "supplierProduct" ADD CONSTRAINT "supplierProduct_legacy_pair" CHECK (("legacySource" IS NULL) = ("legacySourceId" IS NULL));
ALTER TABLE "supplierProductPrice" ADD CONSTRAINT "supplierProductPrice_legacy_pair" CHECK (("legacySource" IS NULL) = ("legacySourceId" IS NULL));
ALTER TABLE "supplierDocument" ADD CONSTRAINT "supplierDocument_legacy_pair" CHECK (("legacySource" IS NULL) = ("legacySourceId" IS NULL));
ALTER TABLE "supplier" ADD CONSTRAINT "supplier_status_enum" CHECK ("status" IN ('lead','intent','deal','archived'));
CREATE UNIQUE INDEX "supplierContact_current_primary" ON "supplierContact" ("supplierId") WHERE "isPrimary" AND "legacySource" IS NULL;
CREATE UNIQUE INDEX "supplierBankAccount_current_default" ON "supplierBankAccount" ("supplierId") WHERE "isDefault" AND "legacySource" IS NULL;
ALTER TABLE "supplierProductPrice" ADD CONSTRAINT "supplierProductPrice_terms" CHECK ("unitPrice" >= 0 AND ("moq" IS NULL OR "moq" >= 0) AND ("validUntil" IS NULL OR "validUntil" >= "quoteDate"));
ALTER TABLE "supplierDocument" ADD CONSTRAINT "supplierDocument_integrity" CHECK ("byteSize" >= 0 AND "sha256" ~ '^[0-9a-f]{64}$');

INSERT INTO "accessRole" ("id", "name", "grants", "updatedAt") VALUES
('access-fumeng-accounting', '会计', '[{"resource":"supplier","action":"read","scope":"all"},{"resource":"supplier_bank_account","action":"read","scope":"all"},{"resource":"supplier_bank_account","action":"create","scope":"all"},{"resource":"supplier_bank_account","action":"update","scope":"all"},{"resource":"supplier_bank_account","action":"delete","scope":"all"},{"resource":"supplier_bank_account","action":"manage","scope":"all"},{"resource":"supplier_document","action":"read","scope":"all"},{"resource":"supplier_document","action":"download","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP),
('access-fumeng-merchandising', '跟单', '[{"resource":"supplier","action":"read","scope":"all"},{"resource":"supplier_contact","action":"read","scope":"all"},{"resource":"supplier_contact","action":"create","scope":"all"},{"resource":"supplier_contact","action":"update","scope":"all"},{"resource":"supplier_quote","action":"read","scope":"all"},{"resource":"supplier_document","action":"read","scope":"all"},{"resource":"supplier_document","action":"download","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
