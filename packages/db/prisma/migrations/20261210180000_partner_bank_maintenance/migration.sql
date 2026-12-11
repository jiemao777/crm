BEGIN;
ALTER TABLE "logisticsBankAccount" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX "logisticsBankAccount_unique_default" ON "logisticsBankAccount" ("logisticsCompanyId")
  WHERE "isDefault";
ALTER TABLE "supplierContact" ADD COLUMN "crmDeletedAt" TIMESTAMP(3);
ALTER TABLE "supplierBankAccount" ADD COLUMN "crmDeletedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "supplierBankAccount_unique_default" ON "supplierBankAccount" ("supplierId")
  WHERE "isDefault" AND "crmDeletedAt" IS NULL;
COMMIT;
