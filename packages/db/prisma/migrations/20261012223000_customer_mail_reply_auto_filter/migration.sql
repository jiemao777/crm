BEGIN;
ALTER TABLE "customerMailReplyTaskRule" ADD COLUMN "filterAutoReplies" BOOLEAN NOT NULL DEFAULT false;
COMMIT;
