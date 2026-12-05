CREATE FUNCTION "quotationDefaultCompany"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."companyId" IS NULL AND NEW."dealId" IS NOT NULL THEN
    SELECT d."companyId" INTO NEW."companyId" FROM deal d WHERE d.id = NEW."dealId";
  END IF;
  IF NEW."rootQuotationId" IS NULL THEN
    NEW."rootQuotationId" := NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "quotationDefaultCompany"
BEFORE INSERT ON quotation
FOR EACH ROW EXECUTE FUNCTION "quotationDefaultCompany"();
