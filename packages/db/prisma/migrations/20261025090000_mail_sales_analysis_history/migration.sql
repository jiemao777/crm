CREATE TABLE "mailSalesAnalysis" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "sourceHash" TEXT NOT NULL,
  "sourceIds" TEXT[] NOT NULL,
  "sourceVersions" JSONB NOT NULL,
  "requestKey" TEXT NOT NULL,
  "slotKey" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "body" TEXT,
  "error" TEXT,
  "leaseUntil" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "mailSalesAnalysis_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailSalesAnalysis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mailSalesAnalysis_requestKey_key" ON "mailSalesAnalysis"("requestKey");
CREATE UNIQUE INDEX "mailSalesAnalysis_slotKey_key" ON "mailSalesAnalysis"("slotKey");
CREATE INDEX "mailSalesAnalysis_userId_email_kind_createdAt_idx" ON "mailSalesAnalysis"("userId", "email", "kind", "createdAt");
