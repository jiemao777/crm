BEGIN;
CREATE TABLE "customerMailReplyTaskRule" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(500) NOT NULL,
    "description" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "executorMode" "CustomerFollowTaskExecutorMode" NOT NULL,
    "roleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "memberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "target" JSONB NOT NULL,
    "effectiveTime" JSONB NOT NULL,
    "deadlineMinutes" INTEGER NOT NULL,
    "reminderMinutes" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "configuredById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerMailReplyTaskRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customerMailReplyTask" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "sourceSyncId" TEXT,
    "inboundSyncKey" TEXT NOT NULL,
    "sourceMessageId" TEXT NOT NULL,
    "sourceRfcMessageId" TEXT NOT NULL,
    "sourceMailboxId" TEXT,
    "sourceMailboxOwnerId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "executorId" TEXT NOT NULL,
    "ruleVersion" INTEGER NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "reminderAt" TIMESTAMP(3) NOT NULL,
    "status" "CustomerFollowTaskStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "completionAttemptId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerMailReplyTask_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customerMailReplyEvent" (
    "id" TEXT NOT NULL,
    "sourceSyncId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "retryAt" TIMESTAMP(3),
    "leaseId" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customerMailReplyEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "customerMailReplyTaskRule_enabled_deletedAt_id_idx" ON "customerMailReplyTaskRule"("enabled", "deletedAt", "id");

CREATE INDEX "customerMailReplyTask_executorId_status_dueAt_id_idx" ON "customerMailReplyTask"("executorId", "status", "dueAt", "id");

CREATE INDEX "customerMailReplyTask_status_reminderAt_id_idx" ON "customerMailReplyTask"("status", "reminderAt", "id");

CREATE INDEX "customerMailReplyTask_companyId_status_id_idx" ON "customerMailReplyTask"("companyId", "status", "id");

CREATE INDEX "customerMailReplyTask_sourceMessageId_status_idx" ON "customerMailReplyTask"("sourceMessageId", "status");

CREATE UNIQUE INDEX "customerMailReplyTask_ruleId_inboundSyncKey_executorId_key" ON "customerMailReplyTask"("ruleId", "inboundSyncKey", "executorId");

CREATE UNIQUE INDEX "customerMailReplyEvent_sourceSyncId_key" ON "customerMailReplyEvent"("sourceSyncId");

CREATE INDEX "customerMailReplyEvent_processedAt_retryAt_createdAt_id_idx" ON "customerMailReplyEvent"("processedAt", "retryAt", "createdAt", "id");

ALTER TABLE "customerMailReplyTask" ADD CONSTRAINT "customerMailReplyTask_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "customerMailReplyTaskRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customerMailReplyTask" ADD CONSTRAINT "customerMailReplyTask_sourceSyncId_fkey" FOREIGN KEY ("sourceSyncId") REFERENCES "emailMessageSync"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customerMailReplyEvent" ADD CONSTRAINT "customerMailReplyEvent_sourceSyncId_fkey" FOREIGN KEY ("sourceSyncId") REFERENCES "emailMessageSync"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
