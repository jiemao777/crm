BEGIN;

ALTER TABLE "productCatalogEntry" ADD COLUMN "customAttributes" JSONB NOT NULL DEFAULT '[]'::JSONB;

CREATE FUNCTION "validProductCustomAttributes"(payload JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  item JSONB;
  field_name TEXT;
  field_text TEXT;
  text_units BIGINT;
BEGIN
  IF payload IS NULL OR jsonb_typeof(payload) <> 'array' THEN RETURN FALSE; END IF;
  IF jsonb_array_length(payload) > 1000 THEN RETURN FALSE; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(payload) LOOP
    IF jsonb_typeof(item) <> 'object' THEN RETURN FALSE; END IF;
    IF (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(item) AS key) IS DISTINCT FROM ARRAY['name','value']::TEXT[] THEN RETURN FALSE; END IF;
    FOREACH field_name IN ARRAY ARRAY['name','value'] LOOP
      IF jsonb_typeof(item -> field_name) <> 'string' THEN RETURN FALSE; END IF;
      field_text := item ->> field_name;
      IF field_name = 'name' AND length(btrim(field_text)) = 0 THEN RETURN FALSE; END IF;
      SELECT COALESCE(SUM(CASE WHEN ascii(substring(field_text FROM position FOR 1)) > 65535 THEN 2 ELSE 1 END), 0)
        INTO text_units FROM generate_series(1, length(field_text)) AS position;
      IF text_units > (CASE WHEN field_name = 'name' THEN 500 ELSE 20000 END) THEN RETURN FALSE; END IF;
    END LOOP;
  END LOOP;
  RETURN TRUE;
END;
$$;

ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_customAttributes_fields" CHECK ("validProductCustomAttributes"("customAttributes"));

COMMIT;
