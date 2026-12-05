BEGIN;

CREATE TYPE "CustomerPoolRuleRunStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETE', 'FAILED');

CREATE TABLE "customerPoolRuleRun" (
  "id" TEXT NOT NULL,
  "ruleId" TEXT NOT NULL,
  "ruleVersion" INTEGER NOT NULL,
  "checkedAt" TIMESTAMP(3) NOT NULL,
  "cursor" TEXT,
  "status" "CustomerPoolRuleRunStatus" NOT NULL DEFAULT 'PENDING',
  "leaseId" UUID,
  "leaseUntil" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "failureCode" VARCHAR(64),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerPoolRuleRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customerPoolRuleRun_positive_versions" CHECK ("ruleVersion" > 0 AND "version" > 0 AND "attempts" >= 0),
  CONSTRAINT "customerPoolRuleRun_lease_pair" CHECK (("leaseId" IS NULL) = ("leaseUntil" IS NULL))
);

CREATE UNIQUE INDEX "customerPoolRuleRun_ruleId_ruleVersion_checkedAt_key" ON "customerPoolRuleRun"("ruleId", "ruleVersion", "checkedAt");
CREATE INDEX "customerPoolRuleRun_status_leaseUntil_createdAt_idx" ON "customerPoolRuleRun"("status", "leaseUntil", "createdAt");

COMMIT;
