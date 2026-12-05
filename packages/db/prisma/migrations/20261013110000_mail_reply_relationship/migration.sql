ALTER TABLE "emailMessage" ADD COLUMN "inReplyToRfcMessageId" TEXT;
ALTER TABLE "emailMessage" ADD COLUMN "replyParentId" TEXT;
ALTER TABLE "emailMessage" ADD COLUMN "systemTagIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "emailMessageSync" ADD COLUMN "providerSent" BOOLEAN;
CREATE INDEX "emailMessage_inReplyToRfcMessageId_idx" ON "emailMessage"("inReplyToRfcMessageId");
CREATE INDEX "emailMessage_replyParentId_idx" ON "emailMessage"("replyParentId");
CREATE INDEX "emailMessage_systemTagIds_idx" ON "emailMessage" USING GIN ("systemTagIds");
ALTER TABLE "emailMessage" ADD CONSTRAINT "emailMessage_replyParentId_fkey" FOREIGN KEY ("replyParentId") REFERENCES "emailMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "emailMessage" AS message
SET "inReplyToRfcMessageId" = lower(trim(both '<>' from trim(attempt.snapshot->>'inReplyTo')))
FROM "emailSendAttempt" AS attempt
WHERE attempt.outcome = 'ACCEPTED'
  AND lower(trim(both '<>' from trim(attempt."messageId"))) = message."rfcMessageId"
  AND jsonb_typeof(attempt.snapshot->'inReplyTo') = 'string'
  AND trim(attempt.snapshot->>'inReplyTo') ~ '^<?[^<>[:space:]]+>?$'
  AND COALESCE(attempt.snapshot->>'automaticReply', 'false') <> 'true';

UPDATE "emailMessage" AS reply
SET "replyParentId" = parent.id
FROM "emailMessage" AS parent
WHERE reply."inReplyToRfcMessageId" = parent."rfcMessageId"
  AND reply.id <> parent.id;
