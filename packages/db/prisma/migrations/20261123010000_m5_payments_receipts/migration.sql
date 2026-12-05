-- CreateEnum
CREATE TYPE "PaymentRequestStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'PAID', 'CANCELLED', 'HISTORICAL');

-- CreateEnum
CREATE TYPE "PaymentRequestKind" AS ENUM ('PREPAYMENT', 'INVOICE', 'BALANCE', 'OTHER');

-- CreateTable
CREATE TABLE "paymentRequest" (
    "id" TEXT NOT NULL,
    "requestNumber" TEXT NOT NULL,
    "kind" "PaymentRequestKind" NOT NULL DEFAULT 'OTHER',
    "supplierId" TEXT,
    "purchaseOrderId" TEXT,
    "payee" TEXT,
    "currency" TEXT NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "applyDate" DATE,
    "dueDate" DATE,
    "reason" TEXT,
    "notes" TEXT,
    "status" "PaymentRequestStatus" NOT NULL DEFAULT 'DRAFT',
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

    CONSTRAINT "paymentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paymentRequestOrder" (
    "id" TEXT NOT NULL,
    "paymentRequestId" TEXT NOT NULL,
    "salesOrderId" TEXT NOT NULL,
    "legacySourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paymentRequestOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paymentRequestHistory" (
    "id" TEXT NOT NULL,
    "paymentRequestId" TEXT NOT NULL,
    "fromStatus" "PaymentRequestStatus",
    "toStatus" "PaymentRequestStatus" NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "changedById" TEXT,
    "changedByName" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paymentRequestHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paymentRequestSequence" (
    "month" VARCHAR(6) NOT NULL,
    "lastValue" INTEGER NOT NULL,

    CONSTRAINT "paymentRequestSequence_pkey" PRIMARY KEY ("month")
);

-- CreateTable
CREATE TABLE "supplierPayment" (
    "id" TEXT NOT NULL,
    "paymentRequestId" TEXT,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" TEXT NOT NULL,
    "exchangeRate" DECIMAL(18,8),
    "baseAmount" DECIMAL(18,4),
    "paymentDate" DATE NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "fundAccountId" TEXT,
    "notes" TEXT,
    "paidById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,
    "legacySource" "LegacySource",
    "legacySourceId" TEXT,
    "legacySnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplierPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipt" (
    "id" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "receiptDate" DATE NOT NULL,
    "currency" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "fundAccountId" TEXT NOT NULL,
    "method" TEXT,
    "bankReference" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiptAllocation" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "salesOrderId" TEXT NOT NULL,
    "orderAmount" DECIMAL(14,2) NOT NULL,
    "receiptAmount" DECIMAL(14,2) NOT NULL,
    "paymentId" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receiptAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiptSequence" (
    "month" VARCHAR(6) NOT NULL,
    "lastValue" INTEGER NOT NULL,

    CONSTRAINT "receiptSequence_pkey" PRIMARY KEY ("month")
);

-- CreateIndex
CREATE UNIQUE INDEX "paymentRequest_requestNumber_key" ON "paymentRequest"("requestNumber");

-- CreateIndex
CREATE INDEX "paymentRequest_legacySource_status_applyDate_idx" ON "paymentRequest"("legacySource", "status", "applyDate");

-- CreateIndex
CREATE INDEX "paymentRequest_ownerId_applyDate_idx" ON "paymentRequest"("ownerId", "applyDate");

-- CreateIndex
CREATE INDEX "paymentRequest_supplierId_idx" ON "paymentRequest"("supplierId");

-- CreateIndex
CREATE INDEX "paymentRequest_purchaseOrderId_idx" ON "paymentRequest"("purchaseOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "paymentRequest_legacySource_legacySourceId_key" ON "paymentRequest"("legacySource", "legacySourceId");

-- CreateIndex
CREATE INDEX "paymentRequestOrder_salesOrderId_idx" ON "paymentRequestOrder"("salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "paymentRequestOrder_paymentRequestId_salesOrderId_key" ON "paymentRequestOrder"("paymentRequestId", "salesOrderId");

-- CreateIndex
CREATE INDEX "paymentRequestHistory_paymentRequestId_changedAt_id_idx" ON "paymentRequestHistory"("paymentRequestId", "changedAt", "id");

-- CreateIndex
CREATE INDEX "supplierPayment_paymentRequestId_idx" ON "supplierPayment"("paymentRequestId");

-- CreateIndex
CREATE INDEX "supplierPayment_paymentDate_idx" ON "supplierPayment"("paymentDate");

-- CreateIndex
CREATE UNIQUE INDEX "supplierPayment_legacySource_legacySourceId_key" ON "supplierPayment"("legacySource", "legacySourceId");

-- CreateIndex
CREATE UNIQUE INDEX "receipt_receiptNumber_key" ON "receipt"("receiptNumber");

-- CreateIndex
CREATE INDEX "receipt_companyId_receiptDate_idx" ON "receipt"("companyId", "receiptDate");

-- CreateIndex
CREATE INDEX "receipt_receiptDate_idx" ON "receipt"("receiptDate");

-- CreateIndex
CREATE UNIQUE INDEX "receiptAllocation_paymentId_key" ON "receiptAllocation"("paymentId");

-- CreateIndex
CREATE INDEX "receiptAllocation_receiptId_idx" ON "receiptAllocation"("receiptId");

-- CreateIndex
CREATE INDEX "receiptAllocation_salesOrderId_idx" ON "receiptAllocation"("salesOrderId");

-- AddForeignKey
ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paymentRequestOrder" ADD CONSTRAINT "paymentRequestOrder_paymentRequestId_fkey" FOREIGN KEY ("paymentRequestId") REFERENCES "paymentRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paymentRequestOrder" ADD CONSTRAINT "paymentRequestOrder_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "salesOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paymentRequestHistory" ADD CONSTRAINT "paymentRequestHistory_paymentRequestId_fkey" FOREIGN KEY ("paymentRequestId") REFERENCES "paymentRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplierPayment" ADD CONSTRAINT "supplierPayment_paymentRequestId_fkey" FOREIGN KEY ("paymentRequestId") REFERENCES "paymentRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplierPayment" ADD CONSTRAINT "supplierPayment_fundAccountId_fkey" FOREIGN KEY ("fundAccountId") REFERENCES "fundAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_fundAccountId_fkey" FOREIGN KEY ("fundAccountId") REFERENCES "fundAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiptAllocation" ADD CONSTRAINT "receiptAllocation_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiptAllocation" ADD CONSTRAINT "receiptAllocation_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "salesOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiptAllocation" ADD CONSTRAINT "receiptAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE FUNCTION "protectFumengFinanceArchive"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD."legacySource" IS NOT NULL OR (TG_OP = 'UPDATE' AND NEW."legacySource" IS NOT NULL) THEN
        RAISE EXCEPTION 'Fumeng archive is read-only' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION "guardPaymentRequestOrder"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    archive "LegacySource";
BEGIN
    IF TG_OP <> 'INSERT' THEN
        SELECT "legacySource" INTO archive FROM "paymentRequest" WHERE id = OLD."paymentRequestId";
        IF archive IS NOT NULL THEN
            RAISE EXCEPTION 'Fumeng payment request relations are read-only' USING ERRCODE = '23514';
        END IF;
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
    END IF;
    SELECT "legacySource" INTO archive FROM "paymentRequest" WHERE id = NEW."paymentRequestId";
    IF archive IS NULL AND (NEW."legacySourceId" IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM "salesOrder" o WHERE o.id = NEW."salesOrderId" AND o."legacySource" IS NULL
    )) THEN
        RAISE EXCEPTION 'Current payment requests can only reference current sales orders' USING ERRCODE = '23514';
    END IF;
    IF archive IS NOT NULL AND NEW."legacySourceId" IS NULL THEN
        RAISE EXCEPTION 'Archived payment request lineage is required' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION "guardReceiptAllocation"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "salesOrder" o JOIN "receipt" r ON r.id = NEW."receiptId"
        WHERE o.id = NEW."salesOrderId" AND o."legacySource" IS NULL AND o."companyId" = r."companyId" AND r."voidedAt" IS NULL
    ) THEN
        RAISE EXCEPTION 'Receipts can only be allocated to current orders of the same customer' USING ERRCODE = '23514';
    END IF;
    IF NEW."orderAmount" <= 0 OR NEW."receiptAmount" <= 0 THEN
        RAISE EXCEPTION 'Allocation amounts must be positive' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "paymentRequest_protect_fumeng" BEFORE UPDATE OR DELETE ON "paymentRequest"
    FOR EACH ROW EXECUTE FUNCTION "protectFumengFinanceArchive"();
CREATE TRIGGER "supplierPayment_protect_fumeng" BEFORE UPDATE OR DELETE ON "supplierPayment"
    FOR EACH ROW EXECUTE FUNCTION "protectFumengFinanceArchive"();
CREATE TRIGGER "paymentRequestOrder_guard" BEFORE INSERT OR UPDATE OR DELETE ON "paymentRequestOrder"
    FOR EACH ROW EXECUTE FUNCTION "guardPaymentRequestOrder"();
CREATE TRIGGER "receiptAllocation_guard" BEFORE INSERT ON "receiptAllocation"
    FOR EACH ROW EXECUTE FUNCTION "guardReceiptAllocation"();

ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_amount_positive" CHECK ("amount" > 0 OR "legacySource" IS NOT NULL);
ALTER TABLE "supplierPayment" ADD CONSTRAINT "supplierPayment_amount_positive" CHECK ("amount" > 0 OR "legacySource" IS NOT NULL);
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_amount_positive" CHECK ("amount" > 0);

INSERT INTO "accessRole" ("id", "name", "grants", "updatedAt") VALUES
    ('fumeng_payment_requester', '请款经办', '[{"resource":"payment_request","action":"read","scope":"own"},{"resource":"payment_request","action":"create","scope":"own"},{"resource":"payment_request","action":"update","scope":"own"},{"resource":"payment_request","action":"export","scope":"own"},{"resource":"supplier","action":"read","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP),
    ('fumeng_payment_approver', '请款审批', '[{"resource":"payment_request","action":"read","scope":"all"},{"resource":"payment_request","action":"approve","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP),
    ('fumeng_payment_registrar', '付款登记', '[{"resource":"payment_request","action":"read","scope":"all"},{"resource":"supplier_payment","action":"read","scope":"all"},{"resource":"supplier_payment","action":"create","scope":"all"},{"resource":"supplier_payment","action":"void","scope":"all"},{"resource":"supplier","action":"read","scope":"all"},{"resource":"finance_report","action":"read","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP),
    ('fumeng_receipt_clerk', '收款核销', '[{"resource":"receipt","action":"read","scope":"all"},{"resource":"receipt","action":"create","scope":"all"},{"resource":"receipt","action":"void","scope":"all"},{"resource":"sales_order","action":"read","scope":"all"},{"resource":"company","action":"read","scope":"all"},{"resource":"finance_report","action":"read","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
