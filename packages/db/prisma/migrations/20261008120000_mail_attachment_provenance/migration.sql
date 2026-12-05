BEGIN;
ALTER TABLE "emailDraftAttachment" ADD COLUMN "sourceMessageId" TEXT;
ALTER TABLE "emailSendAttemptAttachment" ADD COLUMN "sourceMessageId" TEXT;
COMMIT;
