ALTER TABLE "customerSchedule" ADD COLUMN "remindersCheckedAt" TIMESTAMP(3);

CREATE TABLE "customerScheduleReminderNotice" (
  "id" TEXT NOT NULL,
  "scheduleId" TEXT NOT NULL,
  "scheduleVersion" INTEGER NOT NULL,
  "recipientId" TEXT NOT NULL,
  "occurrenceStartsAt" TIMESTAMP(3) NOT NULL,
  "reminderAt" TIMESTAMP(3) NOT NULL,
  "readAt" TIMESTAMP(3),
  "canceledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customerScheduleReminderNotice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customerScheduleReminderNotice_version_check" CHECK ("scheduleVersion" > 0),
  CONSTRAINT "customerScheduleReminderNotice_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "customerSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customerScheduleReminderNotice_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "customer_schedule_reminder_notice_unique" ON "customerScheduleReminderNotice"("scheduleId", "scheduleVersion", "recipientId", "occurrenceStartsAt", "reminderAt");
CREATE INDEX "customerScheduleReminderNotice_recipientId_reminderAt_id_idx" ON "customerScheduleReminderNotice"("recipientId", "reminderAt", "id");
