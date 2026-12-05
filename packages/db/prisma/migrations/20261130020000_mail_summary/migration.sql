CREATE TABLE "mailSummary" (
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "messageId" TEXT NOT NULL REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "result" JSONB,
  "followUps" JSONB NOT NULL DEFAULT '[]',
  "revision" INTEGER NOT NULL DEFAULT 0,
  "leaseToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  PRIMARY KEY ("userId", "messageId")
);

CREATE INDEX "mailSummary_messageId_idx" ON "mailSummary"("messageId");
