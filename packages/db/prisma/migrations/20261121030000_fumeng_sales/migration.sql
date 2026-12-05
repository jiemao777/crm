BEGIN;

CREATE TYPE "SampleFreightPayer" AS ENUM ('COMPANY', 'CUSTOMER', 'SHARED');
CREATE TYPE "SalesOrderApprovalState" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');
CREATE TYPE "SalesOrderMilestoneStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

ALTER TABLE "quotation"
    ADD COLUMN "customerReference" TEXT,
    ADD COLUMN "quotationDate" DATE,
    ADD COLUMN "paymentNetDays" INTEGER,
    ADD COLUMN "deliveryTerms" TEXT,
    ADD COLUMN "packingRequirements" TEXT,
    ALTER COLUMN subtotal TYPE DECIMAL(18,4),
    ALTER COLUMN total TYPE DECIMAL(18,4);

ALTER TABLE "quotationItem"
    ADD COLUMN "productId" TEXT,
    ADD COLUMN "costAmount" DECIMAL(18,6),
    ADD COLUMN "costCurrency" TEXT,
    ADD COLUMN notes TEXT,
    ALTER COLUMN quantity TYPE DECIMAL(18,4),
    ALTER COLUMN "unitPrice" TYPE DECIMAL(18,6),
    ALTER COLUMN "lineTotal" TYPE DECIMAL(18,4);

ALTER TABLE "sample"
    ADD COLUMN "sampleDate" DATE,
    ADD COLUMN "freightPayer" "SampleFreightPayer",
    ADD COLUMN "sampleCost" DECIMAL(18,4),
    ADD COLUMN currency TEXT,
    ADD COLUMN "customerFeedback" TEXT,
    ADD COLUMN "feedbackDate" DATE;

CREATE TABLE "sampleItem" (
    id TEXT PRIMARY KEY,
    "sampleId" TEXT NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    specification TEXT,
    unit TEXT,
    quantity DECIMAL(18,4) NOT NULL,
    "unitPrice" DECIMAL(18,6),
    notes TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "sampleItem_sampleId_fkey" FOREIGN KEY("sampleId") REFERENCES "sample"(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "sampleItem_productId_fkey" FOREIGN KEY("productId") REFERENCES "productCatalogEntry"(id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sampleItem_values_check" CHECK ("lineNo" > 0 AND quantity > 0 AND ("unitPrice" IS NULL OR "unitPrice" >= 0))
);

ALTER TABLE "salesOrder"
    ADD COLUMN "packingRequirements" TEXT,
    ADD COLUMN "deliveryTerms" TEXT,
    ADD COLUMN "portOfLoading" TEXT,
    ADD COLUMN "portOfDischarge" TEXT,
    ADD COLUMN "expectedCompletionDate" DATE,
    ADD COLUMN "expectedDeliveryDate" DATE,
    ADD COLUMN "estimatedCost" DECIMAL(18,4),
    ADD COLUMN "legacySource" TEXT,
    ADD COLUMN "legacySourceId" TEXT,
    ADD COLUMN "legacyNumber" TEXT,
    ADD COLUMN "legacyOwnerId" TEXT,
    ADD COLUMN "legacyPayload" JSONB,
    ADD COLUMN "approvalState" "SalesOrderApprovalState",
    ADD COLUMN "approvalRound" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "submittedById" TEXT,
    ADD COLUMN "approverId" TEXT,
    ADD COLUMN "fallbackApproverId" TEXT,
    ADD CONSTRAINT "salesOrder_fumeng_shape_check" CHECK (
        ("legacySource" IS NULL AND "legacySourceId" IS NULL AND "legacyNumber" IS NULL AND "legacyOwnerId" IS NULL AND "legacyPayload" IS NULL)
        OR ("legacySource" IS NOT DISTINCT FROM 'FUMENG' AND "legacySourceId" IS NOT NULL AND "legacyNumber" IS NOT NULL AND "legacyPayload" IS NOT NULL
            AND jsonb_typeof("legacyPayload") = 'object' AND "dealId" IS NULL AND "quotationId" IS NULL AND "approvalState" IS NULL)
    ),
    ADD CONSTRAINT "salesOrder_approval_separation_check" CHECK (
        "approvalRound" >= 0
        AND ("approvalState" IS DISTINCT FROM 'SUBMITTED' OR ("approvalRound" > 0 AND "submittedById" IS NOT NULL AND "approverId" IS NOT NULL))
        AND ("submittedById" IS NULL OR "submittedById" IS DISTINCT FROM "approverId")
        AND ("submittedById" IS NULL OR "submittedById" IS DISTINCT FROM "fallbackApproverId")
        AND ("fallbackApproverId" IS NULL OR "fallbackApproverId" IS DISTINCT FROM "approverId")
    );

ALTER TABLE "salesOrderItem"
    ADD COLUMN "productId" TEXT,
    ADD COLUMN "productName" TEXT,
    ADD COLUMN specification TEXT,
    ADD COLUMN unit TEXT,
    ADD COLUMN notes TEXT,
    ADD COLUMN "legacySourceId" TEXT,
    ADD COLUMN "legacyPayload" JSONB,
    ALTER COLUMN quantity TYPE DECIMAL(18,4),
    ALTER COLUMN "unitPrice" TYPE DECIMAL(18,6),
    ALTER COLUMN "totalPrice" TYPE DECIMAL(18,4);

CREATE TABLE "salesOrderMilestone" (
    id TEXT PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "plannedDate" DATE,
    "actualDate" DATE,
    "dueDate" DATE,
    "ownerId" TEXT,
    status "SalesOrderMilestoneStatus" NOT NULL DEFAULT 'PENDING',
    note TEXT,
    "legacySourceId" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "salesOrderMilestone_orderId_fkey" FOREIGN KEY("orderId") REFERENCES "salesOrder"(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "salesOrderApprovalEvent" (
    id TEXT PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    round INTEGER NOT NULL,
    event TEXT NOT NULL,
    "actorId" TEXT,
    "reviewerId" TEXT,
    comment TEXT,
    "overrideReason" TEXT,
    "legacySourceId" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "salesOrderApprovalEvent_orderId_fkey" FOREIGN KEY("orderId") REFERENCES "salesOrder"(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "salesOrderStatusHistory" (
    id TEXT PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "actorId" TEXT,
    note TEXT,
    "legacySourceId" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "salesOrderStatusHistory_orderId_fkey" FOREIGN KEY("orderId") REFERENCES "salesOrder"(id) ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "quotationItem" ADD CONSTRAINT "quotationItem_productId_fkey" FOREIGN KEY("productId") REFERENCES "productCatalogEntry"(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "salesOrderItem" ADD CONSTRAINT "salesOrderItem_productId_fkey" FOREIGN KEY("productId") REFERENCES "productCatalogEntry"(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "quotationItem_productId_idx" ON "quotationItem"("productId");
CREATE INDEX "sampleItem_productId_idx" ON "sampleItem"("productId");
CREATE UNIQUE INDEX "sampleItem_sampleId_lineNo_key" ON "sampleItem"("sampleId", "lineNo");
CREATE INDEX "salesOrderItem_productId_idx" ON "salesOrderItem"("productId");
CREATE UNIQUE INDEX "salesOrderItem_legacySourceId_key" ON "salesOrderItem"("legacySourceId");
CREATE UNIQUE INDEX "salesOrder_legacySource_legacySourceId_key" ON "salesOrder"("legacySource", "legacySourceId");
CREATE INDEX "salesOrder_legacySource_legacyOwnerId_idx" ON "salesOrder"("legacySource", "legacyOwnerId");
CREATE INDEX "salesOrder_approverId_approvalState_idx" ON "salesOrder"("approverId", "approvalState");
CREATE INDEX "salesOrder_fallbackApproverId_approvalState_idx" ON "salesOrder"("fallbackApproverId", "approvalState");
CREATE INDEX "salesOrderMilestone_orderId_sortOrder_idx" ON "salesOrderMilestone"("orderId", "sortOrder");
CREATE UNIQUE INDEX "salesOrderMilestone_legacySourceId_key" ON "salesOrderMilestone"("legacySourceId");
CREATE INDEX "salesOrderApprovalEvent_orderId_createdAt_idx" ON "salesOrderApprovalEvent"("orderId", "createdAt");
CREATE UNIQUE INDEX "salesOrderApprovalEvent_legacySourceId_key" ON "salesOrderApprovalEvent"("legacySourceId");
CREATE INDEX "salesOrderStatusHistory_orderId_createdAt_idx" ON "salesOrderStatusHistory"("orderId", "createdAt");
CREATE UNIQUE INDEX "salesOrderStatusHistory_legacySourceId_key" ON "salesOrderStatusHistory"("legacySourceId");

CREATE FUNCTION "preventFumengSalesOrderChange"() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO pg_catalog, public
AS $$
BEGIN
    IF OLD."legacySource" IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '孚盟历史销售订单为只读';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF NEW."legacySource" IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '不可将现行销售单改为历史记录';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION "preventFumengSalesChildChange"() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO pg_catalog, public
AS $$
BEGIN
    IF OLD."legacySourceId" IS NOT NULL OR EXISTS (SELECT 1 FROM "salesOrder" s WHERE s.id = OLD."orderId" AND s."legacySource" IS NOT NULL) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '孚盟历史销售订单明细为只读';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF NEW."legacySourceId" IS NOT NULL OR EXISTS (SELECT 1 FROM "salesOrder" s WHERE s.id = NEW."orderId" AND s."legacySource" IS NOT NULL) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '不可将现行明细改为历史记录';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "salesOrder_protect_fumeng" BEFORE UPDATE OR DELETE ON "salesOrder" FOR EACH ROW EXECUTE FUNCTION "preventFumengSalesOrderChange"();
CREATE TRIGGER "salesOrderItem_protect_fumeng" BEFORE UPDATE OR DELETE ON "salesOrderItem" FOR EACH ROW EXECUTE FUNCTION "preventFumengSalesChildChange"();
CREATE TRIGGER "salesOrderMilestone_protect_fumeng" BEFORE UPDATE OR DELETE ON "salesOrderMilestone" FOR EACH ROW EXECUTE FUNCTION "preventFumengSalesChildChange"();
CREATE TRIGGER "salesOrderApprovalEvent_protect_fumeng" BEFORE UPDATE OR DELETE ON "salesOrderApprovalEvent" FOR EACH ROW EXECUTE FUNCTION "preventFumengSalesChildChange"();
CREATE TRIGGER "salesOrderStatusHistory_protect_fumeng" BEFORE UPDATE OR DELETE ON "salesOrderStatusHistory" FOR EACH ROW EXECUTE FUNCTION "preventFumengSalesChildChange"();

INSERT INTO "accessRole" (id, name, grants, "updatedAt") VALUES
    ('fumeng_sales_approver', '销售合同审核', '[{"resource":"sales_order","action":"approve","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP),
    ('fumeng_sales_tracker', '销售跟单', '[{"resource":"sales_order","action":"track","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

COMMIT;
