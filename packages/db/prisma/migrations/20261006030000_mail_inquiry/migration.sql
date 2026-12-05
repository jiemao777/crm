ALTER TABLE "emailThread" ADD COLUMN "dealId" TEXT;
CREATE INDEX "emailThread_dealId_lastMessageAt_idx" ON "emailThread"("dealId", "lastMessageAt");
ALTER TABLE "emailThread" ADD CONSTRAINT "emailThread_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
