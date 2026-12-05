CREATE UNIQUE INDEX "customerDocument_id_companyId_key" ON "customerDocument"("id", "companyId");
CREATE UNIQUE INDEX "customerSchedule_id_companyId_key" ON "customerSchedule"("id", "companyId");
CREATE TABLE "customerScheduleAttachment" (
  "scheduleId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  CONSTRAINT "customerScheduleAttachment_pkey" PRIMARY KEY ("scheduleId", "documentId"),
  CONSTRAINT "customerScheduleAttachment_scheduleId_companyId_fkey" FOREIGN KEY ("scheduleId", "companyId") REFERENCES "customerSchedule"("id", "companyId") ON DELETE CASCADE ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT "customerScheduleAttachment_documentId_companyId_fkey" FOREIGN KEY ("documentId", "companyId") REFERENCES "customerDocument"("id", "companyId") ON DELETE CASCADE ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX "customerScheduleAttachment_documentId_companyId_idx" ON "customerScheduleAttachment"("documentId", "companyId");
