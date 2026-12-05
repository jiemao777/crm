ALTER TABLE "emailMessage" ADD COLUMN "returnPath" TEXT;
ALTER TABLE "emailMessage" ADD CONSTRAINT "emailMessage_returnPath_length_check" CHECK ("returnPath" IS NULL OR length("returnPath") <= 1024);
