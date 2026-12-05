CREATE TABLE "customerAnalysisReport" (
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "companyId" TEXT NOT NULL REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "language" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "report" JSONB NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("userId", "companyId", "language")
);
CREATE INDEX "customerAnalysisReport_companyId_idx" ON "customerAnalysisReport"("companyId");
