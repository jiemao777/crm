ALTER TABLE "emailSendAttempt" ADD COLUMN "workProcessedVersion" INTEGER;
UPDATE "emailSendAttempt" SET "workProcessedVersion" = "version";
