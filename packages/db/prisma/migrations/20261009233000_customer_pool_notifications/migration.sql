CREATE TABLE "customerPoolNotification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "companyId" TEXT NOT NULL REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "ruleId" TEXT NOT NULL,
  "ruleVersion" INTEGER NOT NULL,
  "settingsVersion" INTEGER NOT NULL,
  "poolVersion" INTEGER NOT NULL,
  "recipientId" TEXT NOT NULL,
  "identity" CHAR(64) NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  "checkedAt" TIMESTAMP(3) NOT NULL,
  "horizon" TIMESTAMP(3) NOT NULL,
  "deliveredAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerPoolNotification_values_check" CHECK (
    "ruleVersion" > 0 AND "settingsVersion" > 0 AND "poolVersion" > 0 AND "version" > 0
    AND "horizon" >= "checkedAt"
    AND "status" IN ('PENDING', 'SENDING', 'SENT', 'CANCELLED', 'UNKNOWN', 'FAILED')
    AND "identity" ~ '^[0-9a-f]{64}$'
  )
);
CREATE INDEX "customerPoolNotification_status_createdAt_id_idx" ON "customerPoolNotification"("status", "createdAt", "id");
CREATE INDEX "customerPoolNotification_ruleId_companyId_idx" ON "customerPoolNotification"("ruleId", "companyId");
CREATE UNIQUE INDEX "customerPoolNotification_active_identity_key" ON "customerPoolNotification"("identity") WHERE "status" IN ('PENDING', 'SENDING', 'SENT', 'UNKNOWN');
