ALTER TABLE "customerSchedule" ADD COLUMN "recurrence" JSONB;

ALTER TABLE "customerSchedule" ADD CONSTRAINT "customerSchedule_recurrence_check" CHECK (
  "recurrence" IS NULL OR (
    jsonb_typeof("recurrence") = 'object'
    AND "recurrence" ? 'unit'
    AND "recurrence" ? 'interval'
    AND "recurrence"->>'unit' IN ('DAY', 'WEEK', 'MONTH')
    AND jsonb_typeof("recurrence"->'interval') = 'number'
    AND ("recurrence"->>'interval')::numeric BETWEEN 1 AND 365
    AND ("recurrence"->>'interval')::numeric = trunc(("recurrence"->>'interval')::numeric)
  )
);
