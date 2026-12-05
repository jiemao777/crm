CREATE TABLE "customerDuplicateSettings" (
    "scenario" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "emailMode" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerDuplicateSettings_pkey" PRIMARY KEY ("scenario"),
    CONSTRAINT "customerDuplicateSettings_scenario_check" CHECK ("scenario" IN ('CUSTOMER', 'LEAD')),
    CONSTRAINT "customerDuplicateSettings_email_mode_check" CHECK ("emailMode" IN ('FULL', 'SUFFIX')),
    CONSTRAINT "customerDuplicateSettings_version_check" CHECK ("version" > 0)
);
