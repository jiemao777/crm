BEGIN;

CREATE TYPE "ShipmentStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'HISTORICAL');

CREATE TYPE "ShipmentType" AS ENUM ('SEA', 'AIR', 'LAND', 'COURIER', 'OTHER');

CREATE TABLE "shipment" (
    "id" TEXT NOT NULL,
    "shipmentNumber" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "logisticsCompanyId" TEXT,
    "shipmentDate" DATE NOT NULL,
    "shipmentType" "ShipmentType" NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'DRAFT',
    "ownerId" TEXT,
    "bookingNo" TEXT,
    "vessel" TEXT,
    "voyage" TEXT,
    "carrier" TEXT,
    "containerNo" TEXT,
    "trackingNo" TEXT,
    "billOfLadingNo" TEXT,
    "customsDeclarationNo" TEXT,
    "portOfLoading" TEXT,
    "portOfDischarge" TEXT,
    "etd" DATE,
    "eta" DATE,
    "actualShippedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "legacySource" TEXT,
    "legacySourceId" TEXT,
    "legacyNumber" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shipment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shipmentOrder" (
    "shipmentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "legacySourceId" TEXT,
    "legacyPayload" JSONB,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipmentOrder_pkey" PRIMARY KEY ("shipmentId","orderId")
);

CREATE TABLE "shipmentItem" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "salesOrderItemId" TEXT,
    "lineNo" INTEGER NOT NULL,
    "productName" TEXT NOT NULL,
    "specification" TEXT,
    "unit" TEXT,
    "hsCode" TEXT,
    "quantity" DECIMAL(18,4) NOT NULL,
    "cartonCount" INTEGER,
    "unitsPerCarton" DECIMAL(18,4),
    "netWeight" DECIMAL(18,4),
    "grossWeight" DECIMAL(18,4),
    "volume" DECIMAL(18,6),
    "notes" TEXT,
    "legacySourceId" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shipmentItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shipmentStatusHistory" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "fromStatus" "ShipmentStatus",
    "toStatus" "ShipmentStatus" NOT NULL,
    "actorId" TEXT,
    "note" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipmentStatusHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shipmentSequence" (
    "month" TEXT NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "shipmentSequence_pkey" PRIMARY KEY ("month")
);

CREATE TABLE "logisticsCompany" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "normalizedCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT,
    "englishName" TEXT,
    "kind" TEXT,
    "contactPerson" TEXT,
    "phone" TEXT,
    "fax" TEXT,
    "email" TEXT,
    "address" TEXT,
    "countryCode" TEXT,
    "province" TEXT,
    "city" TEXT,
    "postcode" TEXT,
    "taxNumber" TEXT,
    "website" TEXT,
    "advantages" TEXT,
    "settlementCurrency" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMP(3),
    "legacySource" TEXT,
    "legacySourceId" TEXT,
    "legacyNumber" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "logisticsCompany_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "logisticsContact" (
    "id" TEXT NOT NULL,
    "logisticsCompanyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "salutation" TEXT,
    "gender" TEXT,
    "position" TEXT,
    "department" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "phone2" TEXT,
    "mobile" TEXT,
    "fax" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "legacySourceId" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "logisticsContact_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "logisticsBankAccount" (
    "id" TEXT NOT NULL,
    "logisticsCompanyId" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNo" TEXT NOT NULL,
    "swiftCode" TEXT,
    "branch" TEXT,
    "currency" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "legacySourceId" TEXT,
    "legacyPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "logisticsBankAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shipment_shipmentNumber_key" ON "shipment"("shipmentNumber");

CREATE INDEX "shipment_status_shipmentDate_id_idx" ON "shipment"("status", "shipmentDate", "id");

CREATE INDEX "shipment_companyId_shipmentDate_idx" ON "shipment"("companyId", "shipmentDate");

CREATE INDEX "shipment_ownerId_shipmentDate_idx" ON "shipment"("ownerId", "shipmentDate");

CREATE INDEX "shipment_logisticsCompanyId_idx" ON "shipment"("logisticsCompanyId");

CREATE UNIQUE INDEX "shipment_id_companyId_key" ON "shipment"("id", "companyId");

CREATE UNIQUE INDEX "shipment_legacySource_legacySourceId_key" ON "shipment"("legacySource", "legacySourceId");

CREATE UNIQUE INDEX "shipmentOrder_legacySourceId_key" ON "shipmentOrder"("legacySourceId");

CREATE INDEX "shipmentOrder_orderId_idx" ON "shipmentOrder"("orderId");

CREATE UNIQUE INDEX "shipmentItem_legacySourceId_key" ON "shipmentItem"("legacySourceId");

CREATE INDEX "shipmentItem_salesOrderItemId_orderId_idx" ON "shipmentItem"("salesOrderItemId", "orderId");

CREATE INDEX "shipmentItem_shipmentId_orderId_idx" ON "shipmentItem"("shipmentId", "orderId");

CREATE UNIQUE INDEX "shipmentItem_shipmentId_lineNo_key" ON "shipmentItem"("shipmentId", "lineNo");

CREATE UNIQUE INDEX "shipmentItem_shipmentId_salesOrderItemId_key" ON "shipmentItem"("shipmentId", "salesOrderItemId");

CREATE INDEX "shipmentStatusHistory_shipmentId_changedAt_id_idx" ON "shipmentStatusHistory"("shipmentId", "changedAt", "id");

CREATE UNIQUE INDEX "logisticsCompany_code_key" ON "logisticsCompany"("code");

CREATE UNIQUE INDEX "logisticsCompany_normalizedCode_key" ON "logisticsCompany"("normalizedCode");

CREATE INDEX "logisticsCompany_legacySource_active_name_idx" ON "logisticsCompany"("legacySource", "active", "name");

CREATE UNIQUE INDEX "logisticsCompany_legacySource_legacySourceId_key" ON "logisticsCompany"("legacySource", "legacySourceId");

CREATE UNIQUE INDEX "logisticsContact_legacySourceId_key" ON "logisticsContact"("legacySourceId");

CREATE INDEX "logisticsContact_logisticsCompanyId_isPrimary_name_idx" ON "logisticsContact"("logisticsCompanyId", "isPrimary", "name");

CREATE UNIQUE INDEX "logisticsBankAccount_legacySourceId_key" ON "logisticsBankAccount"("legacySourceId");

CREATE INDEX "logisticsBankAccount_logisticsCompanyId_isDefault_idx" ON "logisticsBankAccount"("logisticsCompanyId", "isDefault");

CREATE UNIQUE INDEX "salesOrder_id_companyId_key" ON "salesOrder"("id", "companyId");

CREATE UNIQUE INDEX "salesOrderItem_id_orderId_key" ON "salesOrderItem"("id", "orderId");

ALTER TABLE "shipment" ADD CONSTRAINT "shipment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shipment" ADD CONSTRAINT "shipment_logisticsCompanyId_fkey" FOREIGN KEY ("logisticsCompanyId") REFERENCES "logisticsCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shipmentOrder" ADD CONSTRAINT "shipmentOrder_shipmentId_companyId_fkey" FOREIGN KEY ("shipmentId", "companyId") REFERENCES "shipment"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "shipmentOrder" ADD CONSTRAINT "shipmentOrder_orderId_companyId_fkey" FOREIGN KEY ("orderId", "companyId") REFERENCES "salesOrder"("id", "companyId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "shipmentItem" ADD CONSTRAINT "shipmentItem_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "shipmentItem" ADD CONSTRAINT "shipmentItem_shipmentId_orderId_fkey" FOREIGN KEY ("shipmentId", "orderId") REFERENCES "shipmentOrder"("shipmentId", "orderId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "shipmentItem" ADD CONSTRAINT "shipmentItem_salesOrderItemId_orderId_fkey" FOREIGN KEY ("salesOrderItemId", "orderId") REFERENCES "salesOrderItem"("id", "orderId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "shipmentStatusHistory" ADD CONSTRAINT "shipmentStatusHistory_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "logisticsContact" ADD CONSTRAINT "logisticsContact_logisticsCompanyId_fkey" FOREIGN KEY ("logisticsCompanyId") REFERENCES "logisticsCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "logisticsBankAccount" ADD CONSTRAINT "logisticsBankAccount_logisticsCompanyId_fkey" FOREIGN KEY ("logisticsCompanyId") REFERENCES "logisticsCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "shipment"
    ADD CONSTRAINT "shipment_history_shape_check" CHECK (
        ("legacySource" IS NULL AND "legacySourceId" IS NULL AND "legacyNumber" IS NULL AND "legacyPayload" IS NULL AND "status" <> 'HISTORICAL' AND "ownerId" IS NOT NULL)
        OR ("legacySource" IS NOT DISTINCT FROM 'FUMENG' AND "legacySourceId" IS NOT NULL AND "legacyNumber" IS NOT NULL
            AND "legacyPayload" IS NOT NULL AND jsonb_typeof("legacyPayload") = 'object' AND "status" = 'HISTORICAL')
    ),
    ADD CONSTRAINT "shipment_dates_check" CHECK ("eta" IS NULL OR "etd" IS NULL OR "eta" >= "etd");

ALTER TABLE "shipmentItem"
    ADD CONSTRAINT "shipmentItem_quantity_check" CHECK ("quantity" > 0 AND "lineNo" > 0),
    ADD CONSTRAINT "shipmentItem_packing_check" CHECK (
        ("cartonCount" IS NULL OR "cartonCount" >= 0) AND
        ("unitsPerCarton" IS NULL OR "unitsPerCarton" > 0) AND
        ("grossWeight" IS NULL OR "grossWeight" >= 0) AND
        ("netWeight" IS NULL OR "netWeight" >= 0) AND
        ("volume" IS NULL OR "volume" >= 0) AND
        ("grossWeight" IS NULL OR "netWeight" IS NULL OR "grossWeight" >= "netWeight")
    );

ALTER TABLE "shipmentSequence"
    ADD CONSTRAINT "shipmentSequence_range_check" CHECK ("value" BETWEEN 1 AND 9999 AND "month" ~ '^[0-9]{4}(0[1-9]|1[0-2])$');

ALTER TABLE "logisticsCompany"
    ADD CONSTRAINT "logisticsCompany_history_shape_check" CHECK (
        ("legacySource" IS NULL AND "legacySourceId" IS NULL AND "legacyNumber" IS NULL AND "legacyPayload" IS NULL)
        OR ("legacySource" IS NOT DISTINCT FROM 'FUMENG' AND "legacySourceId" IS NOT NULL
            AND "legacyPayload" IS NOT NULL AND jsonb_typeof("legacyPayload") = 'object' AND "deletedAt" IS NULL)
    );

CREATE FUNCTION "protectFumengShipmentHeader"() RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
    IF OLD."legacySource" IS NOT NULL OR (TG_OP = 'UPDATE' AND NEW."legacySource" IS NOT NULL) THEN
        RAISE EXCEPTION 'Fumeng archive is read-only' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$function$;

CREATE FUNCTION "guardShipmentRelations"() RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
    archive TEXT;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        SELECT "legacySource" INTO archive FROM "shipment" WHERE id = OLD."shipmentId";
        IF archive IS NOT NULL OR (TG_TABLE_NAME <> 'shipmentStatusHistory' AND
            CASE WHEN TG_TABLE_NAME = 'shipmentItem' THEN (to_jsonb(OLD)->>'legacySourceId') IS NOT NULL
                 WHEN TG_TABLE_NAME = 'shipmentOrder' THEN (to_jsonb(OLD)->>'legacySourceId') IS NOT NULL
                 ELSE false END) THEN
            RAISE EXCEPTION 'Fumeng shipment relations are read-only' USING ERRCODE = '23514';
        END IF;
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
    END IF;
    SELECT "legacySource" INTO archive FROM "shipment" WHERE id = NEW."shipmentId";
    IF TG_OP = 'UPDATE' AND archive IS NOT NULL THEN
        RAISE EXCEPTION 'Shipment relations cannot be moved into an archive' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'shipmentOrder' THEN
        IF archive IS NULL AND (NEW."legacySourceId" IS NOT NULL OR NEW."legacyPayload" IS NOT NULL OR NOT EXISTS (
            SELECT 1 FROM "salesOrder" o JOIN "company" c ON c.id = o."companyId"
            WHERE o.id = NEW."orderId" AND o."companyId" = NEW."companyId"
                AND o."legacySource" IS NULL AND o."approvalState" = 'APPROVED' AND o."status" <> 'CANCELLED'
                AND c."fumengLegacyId" IS NULL AND c."poolState" = 'PRIVATE'
                AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = c.id)
            )) THEN
            RAISE EXCEPTION 'Only approved current sales orders can be shipped' USING ERRCODE = '23514';
        END IF;
        IF archive IS NOT NULL AND (NEW."legacySourceId" IS NULL OR NOT EXISTS (
            SELECT 1 FROM "salesOrder" o WHERE o.id = NEW."orderId" AND o."legacySource" = 'FUMENG'
            )) THEN
            RAISE EXCEPTION 'Archived shipment order lineage does not match' USING ERRCODE = '23514';
        END IF;
    ELSIF TG_TABLE_NAME = 'shipmentItem' THEN
        IF (archive IS NULL AND (NEW."salesOrderItemId" IS NULL OR NEW."legacySourceId" IS NOT NULL OR NEW."legacyPayload" IS NOT NULL))
            OR (archive IS NOT NULL AND NEW."legacySourceId" IS NULL) THEN
            RAISE EXCEPTION 'Shipment line lineage does not match' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;

CREATE FUNCTION "guardLogisticsArchiveRelations"() RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
    archive TEXT;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        SELECT "legacySource" INTO archive FROM "logisticsCompany" WHERE id = OLD."logisticsCompanyId";
        IF archive IS NOT NULL OR OLD."legacySourceId" IS NOT NULL THEN
            RAISE EXCEPTION 'Fumeng logistics relations are read-only' USING ERRCODE = '23514';
        END IF;
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
    END IF;
    SELECT "legacySource" INTO archive FROM "logisticsCompany" WHERE id = NEW."logisticsCompanyId";
    IF (archive IS NOT NULL AND (TG_OP = 'UPDATE' OR NEW."legacySourceId" IS NULL))
        OR (archive IS NULL AND (NEW."legacySourceId" IS NOT NULL OR NEW."legacyPayload" IS NOT NULL)) THEN
        RAISE EXCEPTION 'Logistics relation lineage does not match' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE TRIGGER "shipment_protect_fumeng" BEFORE UPDATE OR DELETE ON "shipment"
    FOR EACH ROW EXECUTE FUNCTION "protectFumengShipmentHeader"();
CREATE TRIGGER "shipmentOrder_guard_relations" BEFORE INSERT OR UPDATE OR DELETE ON "shipmentOrder"
    FOR EACH ROW EXECUTE FUNCTION "guardShipmentRelations"();
CREATE TRIGGER "shipmentItem_guard_relations" BEFORE INSERT OR UPDATE OR DELETE ON "shipmentItem"
    FOR EACH ROW EXECUTE FUNCTION "guardShipmentRelations"();
CREATE TRIGGER "shipmentStatusHistory_guard_relations" BEFORE UPDATE OR DELETE ON "shipmentStatusHistory"
    FOR EACH ROW EXECUTE FUNCTION "guardShipmentRelations"();
CREATE TRIGGER "logisticsCompany_protect_fumeng" BEFORE UPDATE OR DELETE ON "logisticsCompany"
    FOR EACH ROW EXECUTE FUNCTION "protectFumengShipmentHeader"();
CREATE TRIGGER "logisticsContact_guard_fumeng" BEFORE INSERT OR UPDATE OR DELETE ON "logisticsContact"
    FOR EACH ROW EXECUTE FUNCTION "guardLogisticsArchiveRelations"();
CREATE TRIGGER "logisticsBankAccount_guard_fumeng" BEFORE INSERT OR UPDATE OR DELETE ON "logisticsBankAccount"
    FOR EACH ROW EXECUTE FUNCTION "guardLogisticsArchiveRelations"();

INSERT INTO "accessRole" ("id", "name", "grants", "updatedAt") VALUES
    ('fumeng_shipment_operator', '出运经办', '[{"resource":"shipment","action":"read","scope":"own"},{"resource":"shipment","action":"create","scope":"own"},{"resource":"shipment","action":"update","scope":"own"},{"resource":"sales_order","action":"read","scope":"own"},{"resource":"company","action":"read","scope":"own"},{"resource":"logistics","action":"read","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP),
    ('fumeng_logistics_manager', '物流管理', '[{"resource":"logistics","action":"read","scope":"all"},{"resource":"logistics","action":"create","scope":"all"},{"resource":"logistics","action":"update","scope":"all"},{"resource":"logistics","action":"delete","scope":"all"}]'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

COMMIT;
