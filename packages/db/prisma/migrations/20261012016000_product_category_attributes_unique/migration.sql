BEGIN;

CREATE FUNCTION "validProductCategoryAttributes"(payload JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  unique_names BIGINT;
BEGIN
  IF NOT "validProductCustomAttributes"(payload) THEN RETURN FALSE; END IF;
  SELECT COUNT(DISTINCT btrim(value ->> 'name', U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
    INTO unique_names FROM jsonb_array_elements(payload);
  RETURN unique_names = jsonb_array_length(payload);
END;
$$;

ALTER TABLE "productCatalogEntry" DROP CONSTRAINT "productCatalogEntry_categoryAttributes_fields";
ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_categoryAttributes_fields" CHECK ("validProductCategoryAttributes"("categoryAttributes"));

COMMIT;

