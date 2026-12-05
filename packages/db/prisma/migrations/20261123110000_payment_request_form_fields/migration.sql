BEGIN;

ALTER TABLE "paymentRequest" ADD COLUMN "purchaserName" TEXT;
ALTER TABLE "paymentRequest" ADD COLUMN "contractReference" TEXT;

CREATE TABLE "paymentRequestDocument" (
    "id" TEXT NOT NULL,
    "paymentRequestId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT,
    "storageKey" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paymentRequestDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "paymentRequestDocument_storageKey_key" ON "paymentRequestDocument"("storageKey");
CREATE INDEX "paymentRequestDocument_paymentRequestId_createdAt_idx" ON "paymentRequestDocument"("paymentRequestId", "createdAt");

ALTER TABLE "paymentRequestDocument"
  ADD CONSTRAINT "paymentRequestDocument_paymentRequestId_fkey" FOREIGN KEY ("paymentRequestId") REFERENCES "paymentRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "guardPaymentRequestDocument"() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO pg_catalog, public
AS $$
DECLARE
    archive "LegacySource";
BEGIN
    SELECT "legacySource" INTO archive FROM "paymentRequest"
     WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD."paymentRequestId" ELSE NEW."paymentRequestId" END;
    IF archive IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '孚盟历史请款单的附件只读';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "paymentRequestDocument_guard" BEFORE INSERT OR UPDATE OR DELETE ON "paymentRequestDocument"
    FOR EACH ROW EXECUTE FUNCTION "guardPaymentRequestDocument"();

COMMIT;
