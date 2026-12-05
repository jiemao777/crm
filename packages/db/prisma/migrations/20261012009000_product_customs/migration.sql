BEGIN;

ALTER TABLE "productCatalogEntry" ADD COLUMN "customs" JSONB;

CREATE FUNCTION "validProductCustoms"(payload JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  field_name TEXT;
  field_value JSONB;
  field_text TEXT;
  text_units BIGINT;
BEGIN
  IF payload IS NULL THEN RETURN TRUE; END IF;
  IF jsonb_typeof(payload) <> 'object' THEN RETURN FALSE; END IF;
  IF (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(payload) AS key)
    IS DISTINCT FROM ARRAY['chineseName','englishName','hsCode','rebateRate','vatRate']::TEXT[] THEN RETURN FALSE; END IF;
  FOR field_name, field_value IN SELECT key, value FROM jsonb_each(payload) LOOP
    IF field_name IN ('rebateRate','vatRate') AND field_value = 'null'::JSONB THEN CONTINUE; END IF;
    IF jsonb_typeof(field_value) <> 'string' THEN RETURN FALSE; END IF;
    field_text := field_value #>> '{}';
    IF field_name IN ('rebateRate','vatRate') THEN
      IF field_text !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$' THEN RETURN FALSE; END IF;
      IF field_text::NUMERIC > 100 THEN RETURN FALSE; END IF;
    ELSE
      SELECT COALESCE(SUM(CASE WHEN ascii(substring(field_text FROM position FOR 1)) > 65535 THEN 2 ELSE 1 END), 0)
        INTO text_units FROM generate_series(1, length(field_text)) AS position;
      IF text_units > (CASE WHEN field_name = 'hsCode' THEN 100 ELSE 500 END) THEN RETURN FALSE; END IF;
    END IF;
  END LOOP;
  RETURN TRUE;
END;
$$;

ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_customs_fields"
CHECK ("validProductCustoms"("customs"));

COMMIT;
