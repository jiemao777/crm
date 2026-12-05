BEGIN;
ALTER TABLE "emailMessageSync" ADD COLUMN "inbox" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "emailMessageSync_userId_inbox_createdAt_idx" ON "emailMessageSync"("userId", "inbox", "createdAt");
COMMIT;
