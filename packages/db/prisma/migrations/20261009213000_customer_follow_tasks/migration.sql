CREATE TYPE "CustomerFollowTaskStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELED');
CREATE TABLE "customerFollowTaskRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" VARCHAR(500) NOT NULL,
    "description" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "roleIds" TEXT[] NOT NULL,
    "target" JSONB NOT NULL,
    "days" INTEGER NOT NULL,
    "reminderDays" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "configuredById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerFollowTaskRule_values_check" CHECK (
        length(trim("name")) > 0 AND "version" > 0 AND "days" > 0 AND "reminderDays" >= 0
        AND cardinality("roleIds") > 0 AND array_position("roleIds", NULL) IS NULL
        AND length(trim("createdById")) > 0 AND length(trim("configuredById")) > 0
        AND jsonb_typeof("target") = 'object'
    )
);
CREATE INDEX "customerFollowTaskRule_enabled_deletedAt_id_idx" ON "customerFollowTaskRule"("enabled", "deletedAt", "id");
CREATE TABLE "customerFollowTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ruleId" TEXT NOT NULL,
    "companyId" TEXT,
    "executorId" TEXT NOT NULL,
    "ruleVersion" INTEGER NOT NULL,
    "settingsVersion" INTEGER,
    "basisAt" TIMESTAMP(3) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "reminderAt" TIMESTAMP(3) NOT NULL,
    "status" "CustomerFollowTaskStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "completionSource" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerFollowTask_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "customerFollowTaskRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "customerFollowTask_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "customerFollowTask_values_check" CHECK (
        length(trim("executorId")) > 0 AND "ruleVersion" > 0 AND "version" > 0
        AND ("settingsVersion" IS NULL OR "settingsVersion" > 0)
        AND "dueAt" >= "basisAt" AND "reminderAt" <= "dueAt"
        AND ("status" <> 'COMPLETED' OR ("completedAt" IS NOT NULL AND "completionSource" IS NOT NULL))
    )
);
CREATE UNIQUE INDEX "customerFollowTask_ruleId_companyId_executorId_basisAt_key" ON "customerFollowTask"("ruleId", "companyId", "executorId", "basisAt");
CREATE INDEX "customerFollowTask_executorId_status_dueAt_id_idx" ON "customerFollowTask"("executorId", "status", "dueAt", "id");
CREATE INDEX "customerFollowTask_status_reminderAt_id_idx" ON "customerFollowTask"("status", "reminderAt", "id");
CREATE INDEX "customerFollowTask_companyId_status_id_idx" ON "customerFollowTask"("companyId", "status", "id");
