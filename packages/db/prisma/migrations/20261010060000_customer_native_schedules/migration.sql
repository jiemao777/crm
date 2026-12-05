CREATE TABLE "customerSchedule" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "inputHash" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "isAllDay" BOOLEAN NOT NULL DEFAULT true,
  "timezone" TEXT NOT NULL,
  "canceledAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerSchedule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customerSchedule_interval_check" CHECK ("endsAt" > "startsAt"),
  CONSTRAINT "customerSchedule_version_check" CHECK ("version" > 0),
  CONSTRAINT "customerSchedule_title_check" CHECK (length(trim("title")) > 0),
  CONSTRAINT "customerSchedule_all_day_check" CHECK (NOT "isAllDay" OR ("startsAt" = date_trunc('day', "startsAt") AND "endsAt" = date_trunc('day', "endsAt")))
);
CREATE TABLE "customerScheduleParticipant" (
  "scheduleId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "customerScheduleParticipant_pkey" PRIMARY KEY ("scheduleId", "userId")
);
CREATE UNIQUE INDEX "customerSchedule_createdById_requestId_key" ON "customerSchedule"("createdById", "requestId");
CREATE INDEX "customerSchedule_companyId_startsAt_id_idx" ON "customerSchedule"("companyId", "startsAt", "id");
CREATE INDEX "customerScheduleParticipant_userId_idx" ON "customerScheduleParticipant"("userId");
ALTER TABLE "customerSchedule" ADD CONSTRAINT "customerSchedule_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customerSchedule" ADD CONSTRAINT "customerSchedule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customerScheduleParticipant" ADD CONSTRAINT "customerScheduleParticipant_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "customerSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customerScheduleParticipant" ADD CONSTRAINT "customerScheduleParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
