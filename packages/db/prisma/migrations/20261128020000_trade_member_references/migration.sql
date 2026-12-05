BEGIN;

ALTER TABLE "salesOrder" DROP CONSTRAINT "salesOrder_fumeng_shape_check",
    ALTER COLUMN "legacySource" TYPE "LegacySource" USING "legacySource"::"LegacySource",
    ADD CONSTRAINT "salesOrder_fumeng_shape_check" CHECK (
        ("legacySource" IS NULL AND "legacySourceId" IS NULL AND "legacyNumber" IS NULL AND "legacyOwnerId" IS NULL AND "legacyPayload" IS NULL)
        OR ("legacySource" IS NOT DISTINCT FROM 'FUMENG' AND "legacySourceId" IS NOT NULL AND "legacyNumber" IS NOT NULL AND "legacyPayload" IS NOT NULL
            AND jsonb_typeof("legacyPayload") = 'object' AND "dealId" IS NULL AND "quotationId" IS NULL AND "approvalState" IS NULL)
    );

ALTER TABLE "shipment" DROP CONSTRAINT "shipment_history_shape_check",
    ALTER COLUMN "legacySource" TYPE "LegacySource" USING "legacySource"::"LegacySource",
    ADD CONSTRAINT "shipment_history_shape_check" CHECK (
        ("legacySource" IS NULL AND "legacySourceId" IS NULL AND "legacyNumber" IS NULL AND "legacyPayload" IS NULL AND "status" <> 'HISTORICAL' AND "ownerId" IS NOT NULL)
        OR ("legacySource" IS NOT DISTINCT FROM 'FUMENG' AND "legacySourceId" IS NOT NULL AND "legacyNumber" IS NOT NULL
            AND "legacyPayload" IS NOT NULL AND jsonb_typeof("legacyPayload") = 'object' AND "status" = 'HISTORICAL')
    );

ALTER TABLE "logisticsCompany" DROP CONSTRAINT "logisticsCompany_history_shape_check",
    ALTER COLUMN "legacySource" TYPE "LegacySource" USING "legacySource"::"LegacySource",
    ADD CONSTRAINT "logisticsCompany_history_shape_check" CHECK (
        ("legacySource" IS NULL AND "legacySourceId" IS NULL AND "legacyNumber" IS NULL AND "legacyPayload" IS NULL)
        OR ("legacySource" IS NOT DISTINCT FROM 'FUMENG' AND "legacySourceId" IS NOT NULL
            AND "legacyPayload" IS NOT NULL AND jsonb_typeof("legacyPayload") = 'object' AND "deletedAt" IS NULL)
    );

ALTER TABLE "purchaseOrder" ADD CONSTRAINT "purchaseOrder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "purchaseOrder" ADD CONSTRAINT "purchaseOrder_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "purchaseOrder" ADD CONSTRAINT "purchaseOrder_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "purchaseOrder" ADD CONSTRAINT "purchaseOrder_backupApproverId_fkey" FOREIGN KEY ("backupApproverId") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "purchaseOrder" ADD CONSTRAINT "purchaseOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_backupApproverId_fkey" FOREIGN KEY ("backupApproverId") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "paymentRequest" ADD CONSTRAINT "paymentRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "supplierPayment" ADD CONSTRAINT "supplierPayment_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "supplierPayment" ADD CONSTRAINT "supplierPayment_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "receipt" ADD CONSTRAINT "receipt_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

DO $validation$
DECLARE
    fk record;
    missing boolean;
BEGIN
    FOR fk IN SELECT c.conname, c.conrelid::regclass AS relation, a.attname AS column_name
        FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f' AND NOT c.convalidated AND c.confrelid = '"user"'::regclass
            AND c.conname IN ('purchaseOrder_ownerId_fkey', 'purchaseOrder_submittedById_fkey', 'purchaseOrder_approverId_fkey', 'purchaseOrder_backupApproverId_fkey', 'purchaseOrder_approvedById_fkey', 'paymentRequest_ownerId_fkey', 'paymentRequest_submittedById_fkey', 'paymentRequest_approverId_fkey', 'paymentRequest_backupApproverId_fkey', 'paymentRequest_approvedById_fkey', 'supplierPayment_paidById_fkey', 'supplierPayment_voidedById_fkey', 'shipment_ownerId_fkey', 'receipt_createdById_fkey', 'receipt_voidedById_fkey')
    LOOP
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s t WHERE t.%I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id=t.%I))', fk.relation, fk.column_name, fk.column_name) INTO missing;
        IF NOT missing THEN
            EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', fk.relation, fk.conname);
        END IF;
    END LOOP;
END;
$validation$;

COMMIT;
