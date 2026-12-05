ALTER TABLE "customerSchedule" ALTER COLUMN "companyId" DROP NOT NULL;
CREATE TABLE "workbenchReminderPreference" (
    "userId" TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "hidden" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1
);
