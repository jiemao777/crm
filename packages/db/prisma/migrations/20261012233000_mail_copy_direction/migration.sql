ALTER TABLE "emailMessageSync" ADD COLUMN "direction" "EmailDirection";
CREATE INDEX "emailMessageSync_mailboxAccountId_direction_idx" ON "emailMessageSync"("mailboxAccountId", "direction");
