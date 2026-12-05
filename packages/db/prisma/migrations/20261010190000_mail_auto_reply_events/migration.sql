CREATE TABLE "mailAutoReplyEvent" (
  "id" TEXT NOT NULL,
  "mailboxAccountId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "processedAt" TIMESTAMP(3),
  "retryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mailAutoReplyEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailAutoReplyEvent_attempts_valid" CHECK ("attempts" >= 0),
  CONSTRAINT "mailAutoReplyEvent_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "mailAutoReplyEvent_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mailAutoReplyEvent_mailboxAccountId_messageId_key" ON "mailAutoReplyEvent"("mailboxAccountId", "messageId");
CREATE INDEX "mailAutoReplyEvent_processedAt_retryAt_createdAt_idx" ON "mailAutoReplyEvent"("processedAt", "retryAt", "createdAt");
