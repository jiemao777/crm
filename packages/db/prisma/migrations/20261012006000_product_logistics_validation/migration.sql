CREATE FUNCTION "validProductLogistics"(payload JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  section_name TEXT;
  section_value JSONB;
  field_name TEXT;
  field_value JSONB;
  allowed_fields TEXT[];
BEGIN
  IF payload IS NULL THEN RETURN TRUE; END IF;
  IF jsonb_typeof(payload) <> 'object' THEN RETURN FALSE; END IF;
  IF (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(payload) AS key)
    IS DISTINCT FROM ARRAY['carton', 'packaging', 'product']::TEXT[] THEN RETURN FALSE; END IF;
  FOR section_name, section_value IN SELECT key, value FROM jsonb_each(payload) LOOP
    IF jsonb_typeof(section_value) <> 'object' THEN RETURN FALSE; END IF;
    allowed_fields := CASE section_name
      WHEN 'product' THEN ARRAY['height','length','netWeight','volume','width']
      WHEN 'packaging' THEN ARRAY['description','grossWeight','height','length','productCount','volume','width']
      WHEN 'carton' THEN ARRAY['grossWeight','height','length','netWeight','packagingMethod','productCount','volume','width']
    END;
    IF (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(section_value) AS key)
      IS DISTINCT FROM allowed_fields THEN RETURN FALSE; END IF;
    FOR field_name, field_value IN SELECT key, value FROM jsonb_each(section_value) LOOP
      IF field_name IN ('description', 'packagingMethod') THEN
        IF jsonb_typeof(field_value) <> 'string' OR length(field_value #>> '{}') > 20000 THEN RETURN FALSE; END IF;
      ELSIF field_value <> 'null'::JSONB THEN
        IF jsonb_typeof(field_value) <> 'string' THEN RETURN FALSE; END IF;
        IF field_name = 'productCount' THEN
          IF (field_value #>> '{}') !~ '^(0|[1-9][0-9]{0,11})$' THEN RETURN FALSE; END IF;
        ELSIF (field_value #>> '{}') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' THEN RETURN FALSE;
        END IF;
      END IF;
    END LOOP;
  END LOOP;
  RETURN TRUE;
END;
$$;

ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_logistics_fields"
CHECK ("validProductLogistics"("logistics"));
