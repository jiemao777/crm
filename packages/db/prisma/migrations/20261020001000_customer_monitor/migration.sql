CREATE TABLE "customerMonitorRun" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "accessHash" TEXT NOT NULL,
  "cursor" TEXT,
  "processed" INTEGER NOT NULL DEFAULT 0,
  "leaseToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "error" TEXT,
  "modelId" TEXT,
  "version" TEXT NOT NULL DEFAULT 'customer-monitor-v1'
);
CREATE INDEX "customerMonitorRun_userId_status_checkedAt_idx" ON "customerMonitorRun"("userId", "status", "checkedAt");
CREATE TABLE "customerMonitorSignal" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "runId" TEXT NOT NULL REFERENCES "customerMonitorRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "companyId" TEXT NOT NULL REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "category" TEXT NOT NULL,
  "subgroup" TEXT,
  "priority" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "dueAt" TIMESTAMP(3),
  "confidence" DOUBLE PRECISION NOT NULL,
  "evidence" JSONB NOT NULL,
  "inputHash" TEXT NOT NULL,
  "ignoredAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "customerMonitorSignal_runId_companyId_category_key" ON "customerMonitorSignal"("runId", "companyId", "category");
CREATE INDEX "customerMonitorSignal_runId_category_ignoredAt_idx" ON "customerMonitorSignal"("runId", "category", "ignoredAt");
