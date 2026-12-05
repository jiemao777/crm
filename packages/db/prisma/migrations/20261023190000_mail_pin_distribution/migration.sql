ALTER TABLE "mailPersonalState" ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "mailDistribution" (
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "mailboxId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mailDistribution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailDistribution_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mailDistribution_messageId_recipientId_key" ON "mailDistribution"("messageId", "recipientId");
CREATE INDEX "mailDistribution_actorId_createdAt_idx" ON "mailDistribution"("actorId", "createdAt");
