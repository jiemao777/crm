ALTER TABLE "emailMessage" ADD COLUMN "recipientNames" TEXT NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION "mailRecipientNames"(recipients JSONB) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(string_agg(lower(btrim(recipient->>'name')), E'\n'), '')
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(recipients) = 'array' THEN recipients ELSE '[]'::JSONB END) AS recipient
  WHERE recipient->>'kind' IN ('to', 'cc') AND btrim(coalesce(recipient->>'name', '')) <> ''
$$;

CREATE OR REPLACE FUNCTION "emailMessageAddressTerms"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW."fromAddressTerms" := "mailAddressTerms"(NEW."fromEmail");
  NEW."recipientAddressTerms" := "mailRecipientTerms"(NEW."recipients");
  NEW."recipientNames" := "mailRecipientNames"(NEW."recipients");
  RETURN NEW;
END
$$;

DROP TRIGGER "emailMessageAddressTerms" ON "emailMessage";

CREATE TRIGGER "emailMessageAddressTerms"
BEFORE INSERT OR UPDATE OF "fromEmail", "recipients", "fromAddressTerms", "recipientAddressTerms", "recipientNames" ON "emailMessage"
FOR EACH ROW EXECUTE FUNCTION "emailMessageAddressTerms"();

UPDATE "emailMessage" SET "recipientNames" = "mailRecipientNames"("recipients");
