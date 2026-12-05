CREATE TYPE "CustomerDuplicateScope" AS ENUM ('COMPANY', 'POOL_GROUP');
CREATE TYPE "CustomerPoolOwnershipReviewStatus" AS ENUM ('PENDING', 'RESOLVED');
CREATE TABLE "customerPoolGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerPoolGroup_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customerPoolGroup_name_key" ON "customerPoolGroup"("name");
CREATE TABLE "customerPoolGroupMember" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customerPoolGroupMember_pkey" PRIMARY KEY ("groupId", "userId"),
    CONSTRAINT "customerPoolGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "customerPoolGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customerPoolGroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "customerPoolGroupMember_userId_createdAt_idx" ON "customerPoolGroupMember"("userId", "createdAt");
ALTER TABLE "company" ADD COLUMN "poolGroupId" TEXT;
ALTER TABLE "company" ADD CONSTRAINT "company_poolGroupId_fkey" FOREIGN KEY ("poolGroupId") REFERENCES "customerPoolGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "company_poolGroupId_poolState_id_idx" ON "company"("poolGroupId", "poolState", "id");
CREATE TABLE "customerPoolOrganizationSettings" (
    "id" TEXT NOT NULL DEFAULT 'workspace',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultGroupId" TEXT,
    "activeDuplicateScope" "CustomerDuplicateScope" NOT NULL DEFAULT 'COMPANY',
    "requestedDuplicateScope" "CustomerDuplicateScope",
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerPoolOrganizationSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerPoolOrganizationSettings_defaultGroupId_fkey" FOREIGN KEY ("defaultGroupId") REFERENCES "customerPoolGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "customerPoolOrganizationSettings_enabled_group_check" CHECK (NOT "enabled" OR "defaultGroupId" IS NOT NULL),
    CONSTRAINT "customerPoolOrganizationSettings_active_scope_check" CHECK ("activeDuplicateScope" = 'COMPANY' OR "enabled")
);
CREATE UNIQUE INDEX "customerPoolOrganizationSettings_defaultGroupId_key" ON "customerPoolOrganizationSettings"("defaultGroupId");
CREATE TABLE "customerPoolOwnershipReview" (
    "companyId" TEXT NOT NULL,
    "settingsVersion" INTEGER NOT NULL,
    "status" "CustomerPoolOwnershipReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reasons" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerPoolOwnershipReview_pkey" PRIMARY KEY ("companyId"),
    CONSTRAINT "customerPoolOwnershipReview_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customerPoolOwnershipReview_resolution_check" CHECK (("status" = 'PENDING' AND "resolvedById" IS NULL AND "resolvedAt" IS NULL) OR ("status" = 'RESOLVED' AND "resolvedById" IS NOT NULL AND "resolvedAt" IS NOT NULL))
);
CREATE INDEX "pool_ownership_review_status_version_idx" ON "customerPoolOwnershipReview"("status", "settingsVersion", "companyId");
