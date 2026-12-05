BEGIN;

ALTER TABLE "purchaseOrder"
    ADD COLUMN "automaticApprovalRuleVersion" INTEGER,
    ADD COLUMN "automaticApprovalThresholdCny" DECIMAL(18,2),
    DROP CONSTRAINT "purchaseOrder_current_state",
    DROP CONSTRAINT "purchaseOrder_approval_state";

ALTER TABLE "purchaseOrder"
  ADD CONSTRAINT "purchaseOrder_current_state" CHECK (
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
     "poNumber" ~ '^[A-Z][A-Z0-9]{0,11}-[0-9]{6}-[0-9]{4}$')
  ),
  ADD CONSTRAINT "purchaseOrder_approval_state" CHECK (
    ("automaticApprovalRuleVersion" IS NULL AND "automaticApprovalThresholdCny" IS NULL AND (

    ("status" NOT IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ORDERED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED') OR
     ("submittedById" IS NOT NULL AND "submittedAt" IS NOT NULL AND "approverId" IS NOT NULL AND
      "ownerId" <> "approverId" AND "submittedById" <> "approverId" AND
      ("backupApproverId" IS NULL OR ("backupApproverId" <> "ownerId" AND "backupApproverId" <> "submittedById" AND "backupApproverId" <> "approverId")))) AND
    ("status" NOT IN ('APPROVED', 'ORDERED', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED') OR
     ("approvedAt" IS NOT NULL AND "approvedById" IS NOT NULL AND
      ("approvedById" = "approverId" OR ("backupApproverId" IS NOT NULL AND "approvedById" = "backupApproverId"))))
    )) OR
    ("automaticApprovalRuleVersion" IS NOT NULL AND "automaticApprovalRuleVersion" > 0 AND
     "automaticApprovalThresholdCny" IS NOT NULL AND "automaticApprovalThresholdCny" > 0 AND
     "legacySource" IS NULL AND "baseTotalAmount" IS NOT NULL AND "baseTotalAmount" < "automaticApprovalThresholdCny" AND
     "status" IN ('APPROVED','ORDERED','IN_TRANSIT','DELIVERED','COMPLETED','CANCELLED') AND
     "submittedById" IS NOT NULL AND "submittedAt" IS NOT NULL AND "approvedAt" IS NOT NULL AND
     "approverId" IS NULL AND "backupApproverId" IS NULL AND "approvedById" IS NULL)
  );

COMMIT;
