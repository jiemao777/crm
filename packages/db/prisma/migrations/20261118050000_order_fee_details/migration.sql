ALTER TABLE "salesOrder"
ADD COLUMN IF NOT EXISTS "feeVersion" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "orderFeeItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT TRUE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "orderFeeItem_normalizedName_key" ON "orderFeeItem"("normalizedName");

CREATE TABLE IF NOT EXISTS "salesOrderFee" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "feeItemId" TEXT,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "position" INTEGER NOT NULL,
    "legacy" BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT "salesOrderFee_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "salesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "salesOrderFee_feeItemId_fkey" FOREIGN KEY ("feeItemId") REFERENCES "orderFeeItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "salesOrderFee_source_check" CHECK (("legacy" AND "feeItemId" IS NULL) OR (NOT "legacy" AND "feeItemId" IS NOT NULL AND "amount" >= 0))
);

CREATE INDEX IF NOT EXISTS "salesOrderFee_orderId_position_idx" ON "salesOrderFee"("orderId", "position");
CREATE INDEX IF NOT EXISTS "salesOrderFee_feeItemId_idx" ON "salesOrderFee"("feeItemId");
CREATE UNIQUE INDEX IF NOT EXISTS "salesOrderFee_legacy_order_key" ON "salesOrderFee"("orderId") WHERE "legacy";

INSERT INTO "salesOrderFee" ("id", "orderId", "name", "amount", "position", "legacy")
SELECT 'legacy:' || "id", "id", '历史附加费用', "additionCostAmount", 0, TRUE
FROM "salesOrder"
WHERE "additionCostAmount" IS NOT NULL AND "feeVersion" = 0
ON CONFLICT DO NOTHING;
