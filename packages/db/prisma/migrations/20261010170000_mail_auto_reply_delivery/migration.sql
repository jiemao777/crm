CREATE TABLE "mailAutoReplyRecipientState" (
  "mailboxAccountId" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "nextEligibleAt" TIMESTAMP(3) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mailAutoReplyRecipientState_pkey" PRIMARY KEY ("mailboxAccountId", "recipient"),
  CONSTRAINT "mailAutoReplyRecipientState_valid" CHECK ("version" > 0 AND length("recipient") BETWEEN 3 AND 320),
  CONSTRAINT "mailAutoReplyRecipientState_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "mailAutoReplyDelivery" (
  "id" TEXT NOT NULL,
  "mailboxAccountId" TEXT NOT NULL,
  "sourceMessageId" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "preferenceVersion" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "leaseId" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "attemptId" TEXT,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mailAutoReplyDelivery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailAutoReplyDelivery_valid" CHECK (
    "preferenceVersion" > 0 AND length("recipient") BETWEEN 3 AND 320
    AND length("subject") BETWEEN 1 AND 255 AND "subject" !~ E'[\\r\\n]'
    AND length(btrim("body")) BETWEEN 1 AND 10000
    AND "status" IN ('PENDING', 'SENDING', 'SENT', 'FAILED', 'UNKNOWN', 'CANCELED')
    AND (("leaseId" IS NULL) = ("leaseUntil" IS NULL))
  ),
  CONSTRAINT "mailAutoReplyDelivery_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "mailAutoReplyDelivery_mailboxAccountId_sourceMessageId_key" ON "mailAutoReplyDelivery"("mailboxAccountId", "sourceMessageId");
CREATE INDEX "mailAutoReplyDelivery_status_createdAt_leaseUntil_idx" ON "mailAutoReplyDelivery"("status", "createdAt", "leaseUntil");
CREATE INDEX "mailAutoReplyDelivery_mailboxAccountId_recipient_createdAt_idx" ON "mailAutoReplyDelivery"("mailboxAccountId", "recipient", "createdAt");
