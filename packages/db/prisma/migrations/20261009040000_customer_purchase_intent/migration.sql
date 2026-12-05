BEGIN;
CREATE TYPE "CustomerPurchaseIntent" AS ENUM ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH');
ALTER TABLE "company" ADD COLUMN "purchaseIntent" "CustomerPurchaseIntent";
COMMIT;
