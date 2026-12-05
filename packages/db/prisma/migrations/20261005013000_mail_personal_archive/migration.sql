ALTER TABLE "mailPersonalState" ADD COLUMN "archivedAt" TIMESTAMP(3);
CREATE INDEX "mailPersonalState_userId_archivedAt_idx" ON "mailPersonalState"("userId", "archivedAt");
