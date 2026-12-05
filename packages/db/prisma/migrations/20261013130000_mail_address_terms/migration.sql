ALTER TABLE "emailMessage" ADD COLUMN "fromAddressTerms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "emailMessage" ADD COLUMN "recipientAddressTerms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE OR REPLACE FUNCTION "mailAddressTerms"(address TEXT) RETURNS TEXT[] LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  value TEXT := lower(btrim(coalesce(address, '')));
  tokens TEXT[];
  separators TEXT[];
  result TEXT[] := ARRAY[]::TEXT[];
  term TEXT;
  n INT;
BEGIN
  IF value = '' THEN
    RETURN result;
  END IF;
  tokens := regexp_split_to_array(value, '[@.]');
  separators := ARRAY(SELECT match[1] FROM regexp_matches(value, '([@.])', 'g') AS match);
  n := coalesce(array_length(tokens, 1), 0);
  IF n > 24 THEN
    RETURN ARRAY[value];
  END IF;
  FOR i IN 1..n LOOP
    term := '';
    FOR j IN i..n LOOP
      IF j > i THEN
        term := term || separators[j - 1];
      END IF;
      term := term || tokens[j];
      IF term ~ '^[^@.].*[^@.]$|^[^@.]$' AND NOT term = ANY(result) THEN
        result := array_append(result, term);
      END IF;
    END LOOP;
  END LOOP;
  RETURN result;
END
$$;

CREATE OR REPLACE FUNCTION "mailRecipientTerms"(recipients JSONB) RETURNS TEXT[] LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(array_agg(DISTINCT term), ARRAY[]::TEXT[])
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(recipients) = 'array' THEN recipients ELSE '[]'::JSONB END) AS recipient
  CROSS JOIN LATERAL unnest("mailAddressTerms"(recipient->>'email')) AS term
  WHERE recipient->>'kind' IN ('to', 'cc')
$$;

CREATE OR REPLACE FUNCTION "emailMessageAddressTerms"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW."fromAddressTerms" := "mailAddressTerms"(NEW."fromEmail");
  NEW."recipientAddressTerms" := "mailRecipientTerms"(NEW."recipients");
  RETURN NEW;
END
$$;

CREATE TRIGGER "emailMessageAddressTerms"
BEFORE INSERT OR UPDATE OF "fromEmail", "recipients", "fromAddressTerms", "recipientAddressTerms" ON "emailMessage"
FOR EACH ROW EXECUTE FUNCTION "emailMessageAddressTerms"();

UPDATE "emailMessage" SET "fromAddressTerms" = "mailAddressTerms"("fromEmail"), "recipientAddressTerms" = "mailRecipientTerms"("recipients");

CREATE INDEX "emailMessage_fromAddressTerms_idx" ON "emailMessage" USING GIN ("fromAddressTerms");
CREATE INDEX "emailMessage_recipientAddressTerms_idx" ON "emailMessage" USING GIN ("recipientAddressTerms");
