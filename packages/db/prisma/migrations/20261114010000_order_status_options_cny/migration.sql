CREATE TABLE "salesOrderStatusOption" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phase" "SalesOrderStatus" NOT NULL,
  "sortOrder" INTEGER NOT NULL,
  "sourceId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "salesOrderStatusOption_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "salesOrderStatusOption_name_key" ON "salesOrderStatusOption"("name");
CREATE UNIQUE INDEX "salesOrderStatusOption_sourceId_key" ON "salesOrderStatusOption"("sourceId");
CREATE INDEX "salesOrderStatusOption_sortOrder_idx" ON "salesOrderStatusOption"("sortOrder");

ALTER TABLE "salesOrder"
  ADD COLUMN "statusOptionId" TEXT,
  ADD COLUMN "exchangeRate" DECIMAL(14,4),
  ADD COLUMN "additionCostAmount" DECIMAL(14,2),
  ADD COLUMN "importedReceivedCny" DECIMAL(16,2),
  ADD COLUMN "importedOutstandingCny" DECIMAL(16,2);

CREATE INDEX "salesOrder_statusOptionId_idx" ON "salesOrder"("statusOptionId");

ALTER TABLE "salesOrder"
  ADD CONSTRAINT "salesOrder_statusOptionId_fkey"
  FOREIGN KEY ("statusOptionId") REFERENCES "salesOrderStatusOption"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "salesOrderStatusOption" ("id", "name", "phase", "sortOrder", "updatedAt") VALUES
  ('order_status_draft', '草稿', 'DRAFT', 10, CURRENT_TIMESTAMP),
  ('order_status_confirmed', '已确认', 'CONFIRMED', 20, CURRENT_TIMESTAMP),
  ('order_status_in_production', '生产中', 'IN_PRODUCTION', 30, CURRENT_TIMESTAMP),
  ('order_status_ready_to_ship', '待发货', 'READY_TO_SHIP', 40, CURRENT_TIMESTAMP),
  ('order_status_shipped', '已发货', 'SHIPPED', 50, CURRENT_TIMESTAMP),
  ('order_status_delivered', '已送达', 'DELIVERED', 60, CURRENT_TIMESTAMP),
  ('order_status_completed', '已完成', 'COMPLETED', 70, CURRENT_TIMESTAMP),
  ('order_status_cancelled', '已取消', 'CANCELLED', 80, CURRENT_TIMESTAMP);

UPDATE "salesOrder" AS o
SET "statusOptionId" = s."id"
FROM "salesOrderStatusOption" AS s
WHERE s."phase" = o."status";

UPDATE "salesOrder" SET "exchangeRate" = 100 WHERE "currency" = 'CNY';
