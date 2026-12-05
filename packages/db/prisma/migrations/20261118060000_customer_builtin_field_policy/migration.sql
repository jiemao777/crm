CREATE TABLE "customerBuiltinFieldPolicy" (
    "fieldKey" TEXT NOT NULL PRIMARY KEY,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customer_builtin_field_required_visible" CHECK (NOT "required" OR "visible")
);

CREATE FUNCTION crm_customer_builtin_present(record_data JSONB, field_key TEXT)
RETURNS BOOLEAN LANGUAGE SQL IMMUTABLE AS $$
    SELECT CASE jsonb_typeof(field_value)
        WHEN 'string' THEN (field_value #>> '{}') ~ '[^[:space:]]'
        WHEN 'array' THEN jsonb_array_length(field_value) > 0
        WHEN 'null' THEN false
        ELSE field_value IS NOT NULL
    END
    FROM (
        SELECT CASE
            WHEN field_key = 'website' THEN COALESCE(
                CASE WHEN record_data ->> 'website' ~ '[^[:space:]]' THEN record_data -> 'website' END,
                record_data -> 'domain'
            )
            WHEN field_key LIKE 'contact.%' THEN record_data -> substr(field_key, 9)
            ELSE record_data -> field_key
        END AS field_value
    ) matching_field;
$$;

CREATE FUNCTION crm_customer_require_builtin_fields()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    field_key TEXT;
    incoming JSONB;
    previous JSONB;
BEGIN
    FOR field_key IN
        SELECT "fieldKey" FROM "customerBuiltinFieldPolicy"
        WHERE "required" AND (("fieldKey" LIKE 'contact.%') = (TG_TABLE_NAME = 'contact'))
        ORDER BY "fieldKey"
    LOOP
        incoming := COALESCE(incoming, to_jsonb(NEW));
        IF crm_customer_builtin_present(incoming, field_key) THEN
            CONTINUE;
        END IF;
        IF TG_OP = 'UPDATE' THEN
            previous := COALESCE(previous, to_jsonb(OLD));
            IF NOT crm_customer_builtin_present(previous, field_key) THEN
                CONTINUE;
            END IF;
        END IF;
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'CRM_REQUIRED_FIELD:' || field_key;
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE TRIGGER customer_company_builtin_fields
    BEFORE INSERT OR UPDATE ON "company"
    FOR EACH ROW EXECUTE FUNCTION crm_customer_require_builtin_fields();

CREATE TRIGGER customer_contact_builtin_fields
    BEFORE INSERT OR UPDATE ON "contact"
    FOR EACH ROW EXECUTE FUNCTION crm_customer_require_builtin_fields();
