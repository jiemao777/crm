ALTER TABLE "paymentRequest" ADD COLUMN "purchaseAmount" DECIMAL(18,4),
    ADD CONSTRAINT "paymentRequest_purchaseAmount_check"
    CHECK ("purchaseAmount" IS NULL OR ("purchaseOrderId" IS NOT NULL AND "purchaseAmount" > 0));
