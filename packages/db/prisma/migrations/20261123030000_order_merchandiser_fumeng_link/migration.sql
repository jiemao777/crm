BEGIN;

ALTER TABLE "salesOrder" ADD COLUMN "merchandiserId" TEXT;
ALTER TABLE "salesOrder" ADD COLUMN "fumengContractId" TEXT;

CREATE UNIQUE INDEX "salesOrder_fumengContractId_key" ON "salesOrder"("fumengContractId");
CREATE INDEX "salesOrder_merchandiserId_idx" ON "salesOrder"("merchandiserId");

ALTER TABLE "salesOrder"
  ADD CONSTRAINT "salesOrder_merchandiserId_fkey" FOREIGN KEY ("merchandiserId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "salesOrder"
  ADD CONSTRAINT "salesOrder_fumengContractId_fkey" FOREIGN KEY ("fumengContractId") REFERENCES "salesOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE FUNCTION "guardFumengContractLink"() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO pg_catalog, public
AS $$
BEGIN
    IF NEW."fumengContractId" IS NULL THEN
        RETURN NEW;
    END IF;
    IF NEW."legacySource" IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '历史销售订单不能关联孚盟合同';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM "salesOrder" h
        WHERE h.id = NEW."fumengContractId" AND h."legacySource" = 'FUMENG'
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = '只能关联孚盟历史合同';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "salesOrder_guard_fumeng_link" BEFORE INSERT OR UPDATE OF "fumengContractId" ON "salesOrder"
  FOR EACH ROW EXECUTE FUNCTION "guardFumengContractLink"();

COMMIT;
