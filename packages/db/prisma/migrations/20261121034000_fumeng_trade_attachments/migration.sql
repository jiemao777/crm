BEGIN;

CREATE TABLE "fumengTradeAttachment" (
    "id" TEXT PRIMARY KEY,
    "salesOrderId" TEXT,
    "logisticsCompanyId" TEXT,
    "name" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL CHECK ("byteSize" > 0),
    "sha256" TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
    "storageKey" TEXT NOT NULL UNIQUE,
    "createdAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "fumengTradeAttachment_salesOrderId_fkey" FOREIGN KEY ("salesOrderId")
        REFERENCES "salesOrder" (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fumengTradeAttachment_logisticsCompanyId_fkey" FOREIGN KEY ("logisticsCompanyId")
        REFERENCES "logisticsCompany" (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fumengTradeAttachment_parent_check"
        CHECK (num_nonnulls("salesOrderId", "logisticsCompanyId") = 1)
);

CREATE INDEX "fumengTradeAttachment_salesOrderId_createdAt_id_idx"
    ON "fumengTradeAttachment" ("salesOrderId", "createdAt", "id");
CREATE INDEX "fumengTradeAttachment_logisticsCompanyId_createdAt_id_idx"
    ON "fumengTradeAttachment" ("logisticsCompanyId", "createdAt", "id");

CREATE FUNCTION "protectFumengTradeAttachment"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'Fumeng trade archive is read-only' USING ERRCODE = '23514';
    END IF;
    IF NEW."salesOrderId" IS NOT NULL AND NOT EXISTS (
        SELECT FROM "salesOrder" WHERE id = NEW."salesOrderId" AND "legacySource" = 'FUMENG'
    ) THEN
        RAISE EXCEPTION 'Expected archived sales order' USING ERRCODE = '23514';
    END IF;
    IF NEW."logisticsCompanyId" IS NOT NULL AND NOT EXISTS (
        SELECT FROM "logisticsCompany" WHERE id = NEW."logisticsCompanyId" AND "legacySource" = 'FUMENG'
    ) THEN
        RAISE EXCEPTION 'Expected archived logistics company' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "protectFumengTradeAttachment"
    BEFORE INSERT OR UPDATE OR DELETE ON "fumengTradeAttachment"
    FOR EACH ROW EXECUTE FUNCTION "protectFumengTradeAttachment"();

COMMIT;
