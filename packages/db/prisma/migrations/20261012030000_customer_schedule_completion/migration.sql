ALTER TABLE "customerSchedule" ADD COLUMN "completedAt" TIMESTAMP(3);

ALTER TABLE "customerSchedule" ADD CONSTRAINT "customerSchedule_terminal_state_check"
CHECK ("completedAt" IS NULL OR (isfinite("completedAt") AND "canceledAt" IS NULL));
