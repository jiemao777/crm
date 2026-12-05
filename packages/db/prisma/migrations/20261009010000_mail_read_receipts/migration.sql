BEGIN;
CREATE TABLE "mailReadReceipt" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "attemptId" TEXT NOT NULL REFERENCES "emailSendAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "messageId" TEXT NOT NULL REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "mailboxAccountId" TEXT NOT NULL REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "finalRecipient" TEXT NOT NULL,
  "disposition" TEXT NOT NULL CHECK ("disposition" IN ('displayed', 'deleted', 'dispatched', 'processed')),
  "modifiers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "action" TEXT NOT NULL,
  "sending" TEXT NOT NULL,
  "reportedAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "mailReadReceipt_messageId_attemptId_key" ON "mailReadReceipt"("messageId", "attemptId");
CREATE INDEX "mailReadReceipt_attemptId_reportedAt_idx" ON "mailReadReceipt"("attemptId", "reportedAt");
CREATE INDEX "mailReadReceipt_userId_receivedAt_idx" ON "mailReadReceipt"("userId", "receivedAt");
COMMIT;
