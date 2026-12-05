DROP INDEX "customerFollowTask_ruleId_companyId_executorId_basisAt_key";
CREATE INDEX "customerFollowTask_ruleId_companyId_executorId_basisAt_idx" ON "customerFollowTask"("ruleId", "companyId", "executorId", "basisAt");
CREATE UNIQUE INDEX "customerFollowTask_pending_cycle_key" ON "customerFollowTask"("ruleId", "companyId", "executorId", "basisAt") WHERE "status" = 'PENDING';
