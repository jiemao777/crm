CREATE TABLE "customerActivitySettings" (
    "id" TEXT NOT NULL DEFAULT 'workspace',
    "nonFollowerMail" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerActivitySettings_pkey" PRIMARY KEY ("id")
);
