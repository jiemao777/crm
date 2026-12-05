ALTER TABLE "mailIngestSkip" ADD COLUMN "revokedAt" TIMESTAMP(3), ADD COLUMN "refetchedAt" TIMESTAMP(3);
DROP INDEX "mailIngestSkip_mailboxAccountId_identityKey_key";
CREATE UNIQUE INDEX "mailIngestSkip_provider_identity_key" ON "mailIngestSkip"("mailboxAccountId", "identityKey", "providerMessageId");
