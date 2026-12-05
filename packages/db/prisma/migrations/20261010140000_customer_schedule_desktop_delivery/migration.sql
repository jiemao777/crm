ALTER TABLE "customerScheduleReminderNotice" ADD COLUMN "desktopDeliveredAt" TIMESTAMP(3);
CREATE INDEX "customerScheduleReminderNotice_desktop_pending_idx" ON "customerScheduleReminderNotice" ("recipientId", "createdAt", "id") WHERE "desktopDeliveredAt" IS NULL AND "readAt" IS NULL AND "canceledAt" IS NULL;
