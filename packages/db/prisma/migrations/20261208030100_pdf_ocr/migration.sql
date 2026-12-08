ALTER TABLE "agentTask" ADD COLUMN "pdfFileId" TEXT REFERENCES "pdfToolFile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD COLUMN "ocrRequest" JSONB, ADD COLUMN "ocrPage" INTEGER;
CREATE INDEX "agentTask_pdfFileId_createdAt_idx" ON "agentTask"("pdfFileId", "createdAt");
