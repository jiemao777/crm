ALTER TABLE "salesOrder"
  ADD COLUMN "performanceOwnerId" TEXT,
  ADD COLUMN "orderName" TEXT,
  ADD COLUMN "orderDate" TIMESTAMP(3),
  ADD COLUMN "customerAddress" VARCHAR(10000),
  ADD COLUMN "priceTermsNote" TEXT,
  ADD COLUMN "paymentMethodNote" TEXT;

CREATE INDEX "salesOrder_performanceOwnerId_idx" ON "salesOrder"("performanceOwnerId");

ALTER TABLE "salesOrder"
  ADD CONSTRAINT "salesOrder_performanceOwnerId_fkey"
  FOREIGN KEY ("performanceOwnerId") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "paymentPlanTemplate" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "installments" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "paymentPlanTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "paymentPlanTemplate_name_key" ON "paymentPlanTemplate"("name");

CREATE TABLE "orderPaymentPlan" (
  "orderId" TEXT NOT NULL,
  "paymentPlanId" TEXT NOT NULL,
  "templateVersion" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "installments" JSONB NOT NULL,
  CONSTRAINT "orderPaymentPlan_pkey" PRIMARY KEY ("orderId")
);

CREATE INDEX "orderPaymentPlan_paymentPlanId_idx" ON "orderPaymentPlan"("paymentPlanId");

ALTER TABLE "orderPaymentPlan"
  ADD CONSTRAINT "orderPaymentPlan_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "salesOrder"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "orderPaymentPlan"
  ADD CONSTRAINT "orderPaymentPlan_paymentPlanId_fkey"
  FOREIGN KEY ("paymentPlanId") REFERENCES "paymentPlanTemplate"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
