ALTER TABLE "customerSchedule" ADD COLUMN "reminders" JSONB;

ALTER TABLE "customerSchedule" ADD CONSTRAINT "customerSchedule_reminders_check" CHECK (
  "reminders" IS NULL OR CASE
    WHEN jsonb_typeof("reminders") = 'array' THEN jsonb_array_length("reminders") <= 100
    ELSE FALSE
  END
);
