ALTER TABLE "company" ADD COLUMN "customerArchivedAt" TIMESTAMP(3);

CREATE FUNCTION "record_customer_archive_time"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."customerType" <> 'LEAD' AND NEW."customerArchivedAt" IS NULL THEN
        IF TG_OP = 'INSERT' THEN
            NEW."customerArchivedAt" := statement_timestamp();
        ELSIF OLD."customerType" = 'LEAD' THEN
            NEW."customerArchivedAt" := statement_timestamp();
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "company_customer_archive_time"
BEFORE INSERT OR UPDATE OF "customerType" ON "company"
FOR EACH ROW EXECUTE FUNCTION "record_customer_archive_time"();
