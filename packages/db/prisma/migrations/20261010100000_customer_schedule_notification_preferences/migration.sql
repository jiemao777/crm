CREATE TABLE "customerScheduleNotificationPreference" (
  "userId" TEXT NOT NULL,
  "desktopEnabled" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerScheduleNotificationPreference_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "customer_schedule_notification_preference_version_positive" CHECK ("version" > 0),
  CONSTRAINT "customerScheduleNotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
