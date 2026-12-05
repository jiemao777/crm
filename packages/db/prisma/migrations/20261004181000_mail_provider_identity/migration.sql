ALTER TABLE "emailMessageSync" ADD COLUMN "mailboxAddress" TEXT, ADD COLUMN "providerMessageId" TEXT;
CREATE INDEX "emailMessageSync_provider_lookup_idx" ON "emailMessageSync"("userId", "source", "mailboxAddress", "providerMessageId");
