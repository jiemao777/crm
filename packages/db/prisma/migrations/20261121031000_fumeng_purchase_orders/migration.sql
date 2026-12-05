CREATE TYPE "PurchaseOrderStatus" AS ENUM (
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ORDERED',
  'IN_TRANSIT', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'HISTORICAL'
);

CREATE TABLE "purchaseOrder" (
  "id" TEXT NOT NULL,
  "poNumber" TEXT NOT NULL,
  "supplierId" TEXT,
  "supplierOrderNumber" TEXT,
  "orderDate" DATE,
  "expectedDeliveryDate" DATE,
  "actualDeliveryDate" DATE,
  "etd" DATE,
  "eta" DATE,
  "trackingNo" TEXT,
  "carrier" TEXT,
  "currency" TEXT NOT NULL,
  "exchangeRate" DECIMAL(18,8),
  "subtotal" DECIMAL(18,4),
  "shippingCost" DECIMAL(18,4),
  "taxRate" DECIMAL(9,4),
  "taxAmount" DECIMAL(18,4),
  "totalAmount" DECIMAL(18,4),
  "baseCurrency" TEXT NOT NULL DEFAULT 'CNY',
  "baseTotalAmount" DECIMAL(18,4),
  "paymentTerms" TEXT,
  "paymentNetDays" INTEGER,
  "incoterm" TEXT,
  "notes" TEXT,
  "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "ownerId" TEXT,
  "submittedById" TEXT,
  "submittedAt" TIMESTAMP(3),
  "approverId" TEXT,
  "backupApproverId" TEXT,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "legacySource" "LegacySource",
  "legacySourceId" TEXT,
  "legacyNumber" TEXT,
  "legacySnapshot" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchaseOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchaseOrder_legacy_state" CHECK (
    ("legacySource" IS NULL AND "legacySourceId" IS NULL AND "status" <> 'HISTORICAL') OR
    ("legacySource" IS NOT NULL AND "legacySourceId" IS NOT NULL AND "legacyNumber" IS NOT NULL AND "status" = 'HISTORICAL')
  ),
  CONSTRAINT "purchaseOrder_current_state" CHECK (
    "legacySource" IS NOT NULL OR
    ("supplierId" IS NOT NULL AND "ownerId" IS NOT NULL AND "orderDate" IS NOT NULL AND
     "currency" ~ '^[A-Z]{3}$' AND "baseCurrency" = 'CNY' AND
     "exchangeRate" IS NOT NULL AND "exchangeRate" > 0 AND
     ("currency" <> 'CNY' OR "exchangeRate" = 100) AND
     "subtotal" IS NOT NULL AND "subtotal" >= 0 AND
     "shippingCost" IS NOT NULL AND "shippingCost" >= 0 AND
     "taxRate" IS NOT NULL AND "taxRate" BETWEEN 0 AND 100 AND
     "taxAmount" IS NOT NULL AND "taxAmount" >= 0 AND
     "totalAmount" IS NOT NULL AND "totalAmount" = "subtotal" + "shippingCost" + "taxAmount" AND
     "baseTotalAmount" IS NOT NULL AND "baseTotalAmount" >= 0 AND
     "poNumber" ~ '^PO-[0-9]{6}-[0-9]{4}$')
  ),
  CONSTRAINT "purchaseOrder_approval_state" CHECK (
    ("status" NOT IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ORDERED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED') OR
     ("submittedById" IS NOT NULL AND "submittedAt" IS NOT NULL AND "approverId" IS NOT NULL AND
      "ownerId" <> "approverId" AND "submittedById" <> "approverId" AND
      ("backupApproverId" IS NULL OR ("backupApproverId" <> "ownerId" AND "backupApproverId" <> "submittedById" AND "backupApproverId" <> "approverId")))) AND
    ("status" NOT IN ('APPROVED', 'ORDERED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED') OR
     ("approvedAt" IS NOT NULL AND "approvedById" IS NOT NULL AND
      ("approvedById" = "approverId" OR ("backupApproverId" IS NOT NULL AND "approvedById" = "backupApproverId"))))
  )
);

CREATE TABLE "purchaseOrderItem" (
  "id" TEXT NOT NULL,
  "purchaseOrderId" TEXT NOT NULL,
  "lineNo" INTEGER NOT NULL,
  "salesOrderItemId" TEXT,
  "productId" TEXT,
  "supplierProductId" TEXT,
  "productName" TEXT NOT NULL,
  "specification" TEXT,
  "supplierSku" TEXT,
  "hsCode" TEXT,
  "unit" TEXT,
  "quantity" DECIMAL(18,4) NOT NULL,
  "unitPrice" DECIMAL(18,6) NOT NULL,
  "amount" DECIMAL(18,4) NOT NULL,
  "currency" TEXT NOT NULL,
  "exchangeRate" DECIMAL(18,8),
  "baseAmount" DECIMAL(18,4),
  "notes" TEXT,
  "legacySourceId" TEXT,
  "legacySnapshot" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchaseOrderItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchaseOrderItem_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "purchaseOrderItem_salesOrderItemId_fkey" FOREIGN KEY ("salesOrderItemId") REFERENCES "salesOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchaseOrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "productCatalogEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchaseOrderItem_supplierProductId_fkey" FOREIGN KEY ("supplierProductId") REFERENCES "supplierProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchaseOrderItem_current_amount" CHECK (
    "lineNo" > 0 AND ("legacySourceId" IS NOT NULL OR
      ("quantity" > 0 AND "unitPrice" >= 0 AND "amount" = round("quantity" * "unitPrice", 4) AND
       "currency" ~ '^[A-Z]{3}$' AND "exchangeRate" IS NOT NULL AND "exchangeRate" > 0 AND
       ("currency" <> 'CNY' OR "exchangeRate" = 100) AND "baseAmount" = round("amount" * "exchangeRate" / 100, 2) AND
       "baseAmount" IS NOT NULL))
  )
);

CREATE TABLE "purchaseOrderStatusHistory" (
  "id" TEXT NOT NULL,
  "purchaseOrderId" TEXT NOT NULL,
  "fromStatus" "PurchaseOrderStatus",
  "toStatus" "PurchaseOrderStatus" NOT NULL,
  "action" TEXT NOT NULL,
  "note" TEXT,
  "changedById" TEXT,
  "changedByName" TEXT,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "legacySourceId" TEXT,
  "legacySnapshot" JSONB,
  CONSTRAINT "purchaseOrderStatusHistory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchaseOrderStatusHistory_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "purchaseOrderSequence" (
  "month" VARCHAR(6) NOT NULL,
  "lastValue" INTEGER NOT NULL,
  CONSTRAINT "purchaseOrderSequence_pkey" PRIMARY KEY ("month"),
  CONSTRAINT "purchaseOrderSequence_month_value" CHECK ("month" ~ '^[0-9]{6}$' AND "lastValue" BETWEEN 1 AND 9999)
);

CREATE UNIQUE INDEX "purchaseOrder_poNumber_key" ON "purchaseOrder"("poNumber");
CREATE UNIQUE INDEX "purchaseOrder_legacySource_legacySourceId_key" ON "purchaseOrder"("legacySource", "legacySourceId");
CREATE INDEX "purchaseOrder_legacySource_status_orderDate_idx" ON "purchaseOrder"("legacySource", "status", "orderDate");
CREATE INDEX "purchaseOrder_ownerId_orderDate_idx" ON "purchaseOrder"("ownerId", "orderDate");
CREATE INDEX "purchaseOrder_supplierId_idx" ON "purchaseOrder"("supplierId");
CREATE UNIQUE INDEX "purchaseOrderItem_purchaseOrderId_lineNo_key" ON "purchaseOrderItem"("purchaseOrderId", "lineNo");
CREATE UNIQUE INDEX "purchaseOrderItem_purchaseOrderId_legacySourceId_key" ON "purchaseOrderItem"("purchaseOrderId", "legacySourceId");
CREATE INDEX "purchaseOrderItem_salesOrderItemId_idx" ON "purchaseOrderItem"("salesOrderItemId");
CREATE INDEX "purchaseOrderItem_productId_idx" ON "purchaseOrderItem"("productId");
CREATE INDEX "purchaseOrderItem_supplierProductId_idx" ON "purchaseOrderItem"("supplierProductId");
CREATE UNIQUE INDEX "purchaseOrderStatusHistory_purchaseOrderId_legacySourceId_key" ON "purchaseOrderStatusHistory"("purchaseOrderId", "legacySourceId");
CREATE INDEX "purchaseOrderStatusHistory_purchaseOrderId_changedAt_id_idx" ON "purchaseOrderStatusHistory"("purchaseOrderId", "changedAt", "id");

INSERT INTO "accessRole" ("id", "name", "grants", "updatedAt") VALUES
('access-fumeng-purchase-operator', '采购经办', '[{"resource":"purchase_order","action":"read","scope":"own"},{"resource":"purchase_order","action":"create","scope":"own"},{"resource":"purchase_order","action":"update","scope":"own"},{"resource":"purchase_order","action":"export","scope":"own"},{"resource":"supplier","action":"read","scope":"all"},{"resource":"product","action":"read","scope":"all"},{"resource":"sales_order","action":"read","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP),
('access-fumeng-purchase-approver', '采购审批', '[{"resource":"purchase_order","action":"read","scope":"all"},{"resource":"purchase_order","action":"approve","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
