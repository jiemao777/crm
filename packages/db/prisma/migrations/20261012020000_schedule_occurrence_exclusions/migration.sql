ALTER TABLE "customerSchedule" ADD COLUMN "excludedOccurrences" JSONB NOT NULL DEFAULT '[]';

CREATE FUNCTION "validCustomerScheduleExclusions"(items JSONB) RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  item JSONB;
  number NUMERIC;
  seen NUMERIC[] := ARRAY[]::NUMERIC[];
BEGIN
  IF jsonb_typeof(items) <> 'array' THEN RETURN FALSE; END IF;
  IF jsonb_array_length(items) > 1000 THEN RETURN FALSE; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    IF jsonb_typeof(item) <> 'number' THEN RETURN FALSE; END IF;
    number := item::TEXT::NUMERIC;
    IF number < 0 OR number > 9007199254740990 OR number <> trunc(number) THEN RETURN FALSE; END IF;
    IF array_position(seen, number) IS NOT NULL THEN RETURN FALSE; END IF;
    seen := array_append(seen, number);
  END LOOP;
  RETURN TRUE;
END;
$$;

ALTER TABLE "customerSchedule" ADD CONSTRAINT "customerSchedule_excludedOccurrences_check"
CHECK ("validCustomerScheduleExclusions"("excludedOccurrences"));
