CREATE TABLE "customerScheduleOccurrenceEdit" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "parentScheduleId" TEXT NOT NULL,
    "occurrenceIndex" BIGINT NOT NULL,
    "replacementScheduleId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "editedById" TEXT NOT NULL,
    "originalStartsAt" TIMESTAMP(3) NOT NULL,
    "originalEndsAt" TIMESTAMP(3) NOT NULL,
    "parentVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customerScheduleOccurrenceEdit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerScheduleOccurrenceEdit_index_check" CHECK ("occurrenceIndex" >= 0 AND "occurrenceIndex" <= 9007199254740990),
    CONSTRAINT "customerScheduleOccurrenceEdit_parent_version_check" CHECK ("parentVersion" > 0),
    CONSTRAINT "customerScheduleOccurrenceEdit_distinct_check" CHECK ("parentScheduleId" <> "replacementScheduleId"),
    CONSTRAINT "customerScheduleOccurrenceEdit_dates_check" CHECK ("originalEndsAt" > "originalStartsAt"),
    CONSTRAINT "customerScheduleOccurrenceEdit_hash_check" CHECK ("inputHash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "customerScheduleOccurrenceEdit_request_check" CHECK ("requestId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
);
CREATE UNIQUE INDEX "customerScheduleOccurrenceEdit_replacementScheduleId_key" ON "customerScheduleOccurrenceEdit"("replacementScheduleId");
CREATE UNIQUE INDEX "customerScheduleOccurrenceEdit_requestId_key" ON "customerScheduleOccurrenceEdit"("requestId");
CREATE UNIQUE INDEX "customerScheduleOccurrenceEdit_replacement_company_key" ON "customerScheduleOccurrenceEdit"("replacementScheduleId", "companyId");
CREATE UNIQUE INDEX "customerScheduleOccurrenceEdit_parentScheduleId_occurrenceIndex_key" ON "customerScheduleOccurrenceEdit"("parentScheduleId", "occurrenceIndex");
CREATE INDEX "customerScheduleOccurrenceEdit_companyId_parentScheduleId_idx" ON "customerScheduleOccurrenceEdit"("companyId", "parentScheduleId");
ALTER TABLE "customerScheduleOccurrenceEdit" ADD CONSTRAINT "customerScheduleOccurrenceEdit_parentScheduleId_companyId_fkey" FOREIGN KEY ("parentScheduleId", "companyId") REFERENCES "customerSchedule"("id", "companyId") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "customerScheduleOccurrenceEdit" ADD CONSTRAINT "customerScheduleOccurrenceEdit_replacementScheduleId_companyId_fkey" FOREIGN KEY ("replacementScheduleId", "companyId") REFERENCES "customerSchedule"("id", "companyId") ON DELETE CASCADE ON UPDATE NO ACTION;
