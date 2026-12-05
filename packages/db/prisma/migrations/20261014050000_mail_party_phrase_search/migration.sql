DROP TRIGGER "emailMessageAddressTerms" ON "emailMessage";
DROP FUNCTION "emailMessageAddressTerms"();
DROP INDEX "emailMessage_fromAddressTerms_idx";
DROP INDEX "emailMessage_recipientAddressTerms_idx";
ALTER TABLE "emailMessage" DROP COLUMN "fromAddressTerms";
ALTER TABLE "emailMessage" DROP COLUMN "recipientAddressTerms";
ALTER TABLE "emailMessage" DROP COLUMN "recipientNames";
DROP FUNCTION "mailRecipientTerms"(JSONB);
DROP FUNCTION "mailAddressTerms"(TEXT);
DROP FUNCTION "mailRecipientNames"(JSONB);

ALTER TABLE "emailMessage" ADD COLUMN "fromSearch" TEXT NOT NULL DEFAULT '';
ALTER TABLE "emailMessage" ADD COLUMN "recipientSearch" TEXT NOT NULL DEFAULT '';

CREATE FUNCTION "mailSearchWords"(value TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN words = '' THEN '' ELSE ' ' || words END
  FROM (
    SELECT btrim(regexp_replace(
      regexp_replace(
        regexp_replace(lower(coalesce(value, '')), '([^0-9])([0-9])', '\1 \2', 'g'),
        '([0-9])([^0-9])', '\1 \2', 'g'
      ),
      '[\s!-/:-@\[-`{-\u00BF\u00D7\u00F7\u2000-\u206F\u3000-\u303F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]+', ' ', 'g'
    )) AS words
  ) AS normalized
$$;

CREATE FUNCTION "mailPartySearch"(email TEXT, name TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT concat_ws(E'\n', nullif("mailSearchWords"(email), ''), nullif("mailSearchWords"(name), ''))
$$;

CREATE FUNCTION "mailRecipientSearch"(recipients JSONB) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(string_agg(nullif("mailPartySearch"(recipient->>'email', recipient->>'name'), ''), E'\n'), '')
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(recipients) = 'array' THEN recipients ELSE '[]'::JSONB END) AS recipient
  WHERE recipient->>'kind' IN ('to', 'cc')
$$;

CREATE FUNCTION "emailMessagePartySearch"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW."fromSearch" := "mailPartySearch"(NEW."fromEmail", NEW."fromName");
  NEW."recipientSearch" := "mailRecipientSearch"(NEW."recipients");
  RETURN NEW;
END
$$;

CREATE TRIGGER "emailMessagePartySearch"
BEFORE INSERT OR UPDATE OF "fromEmail", "fromName", "recipients", "fromSearch", "recipientSearch" ON "emailMessage"
FOR EACH ROW EXECUTE FUNCTION "emailMessagePartySearch"();

UPDATE "emailMessage" SET "fromSearch" = "mailPartySearch"("fromEmail", "fromName"), "recipientSearch" = "mailRecipientSearch"("recipients");
