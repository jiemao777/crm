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
  tokens := regexp_split_to_array(value, '[@.-]');
  separators := ARRAY(SELECT match[1] FROM regexp_matches(value, '([@.-])', 'g') AS match);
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
      IF term ~ '^[^@.-].*[^@.-]$|^[^@.-]$' AND NOT term = ANY(result) THEN
        result := array_append(result, term);
      END IF;
    END LOOP;
  END LOOP;
  RETURN result;
END
$$;

UPDATE "emailMessage" SET "fromAddressTerms" = "mailAddressTerms"("fromEmail"), "recipientAddressTerms" = "mailRecipientTerms"("recipients");
