ALTER TABLE "company" ADD COLUMN "fumengLegacyId" TEXT;

CREATE UNIQUE INDEX "company_fumengLegacyId_key" ON "company"("fumengLegacyId");

CREATE FUNCTION "preventFumengCustomerArchiveChange"() RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
    IF OLD."fumengLegacyId" IS NOT NULL THEN
        RAISE EXCEPTION 'Fumeng customer archive is read-only' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF NEW."fumengLegacyId" IS NOT NULL THEN
        RAISE EXCEPTION 'Existing customers cannot be converted to a Fumeng archive' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE TRIGGER "company_protect_fumeng" BEFORE UPDATE OR DELETE ON "company"
FOR EACH ROW EXECUTE FUNCTION "preventFumengCustomerArchiveChange"();
