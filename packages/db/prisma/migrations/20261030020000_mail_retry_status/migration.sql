ALTER TABLE "mailIngestSkip"
  ADD COLUMN "retryStatus" TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "retryError" TEXT,
  ADD COLUMN "retryAttemptedAt" TIMESTAMP(3);
UPDATE "mailIngestSkip" SET "retryStatus" = 'DONE' WHERE "refetchedAt" IS NOT NULL;
ALTER TABLE "mailIngestSkip" ADD CONSTRAINT "mailIngestSkip_retry_status_check" CHECK ("retryStatus" IN ('PENDING', 'DONE', 'MISSING', 'FAILED', 'CONFLICT', 'RECONNECT'));
CREATE INDEX "mailIngestSkip_retry_queue_idx" ON "mailIngestSkip"("mailboxAccountId", "retryStatus", "revokedAt") WHERE "refetchedAt" IS NULL;
