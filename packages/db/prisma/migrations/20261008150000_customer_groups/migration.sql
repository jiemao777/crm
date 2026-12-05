BEGIN;
CREATE TABLE "customerGroup" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "parentId" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerGroup_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "customerGroupMembership" (
  "companyId" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customerGroupMembership_pkey" PRIMARY KEY ("companyId", "groupId")
);
CREATE INDEX "customerGroup_parentId_position_idx" ON "customerGroup"("parentId", "position");
CREATE INDEX "customerGroupMembership_groupId_idx" ON "customerGroupMembership"("groupId");
ALTER TABLE "customerGroup" ADD CONSTRAINT "customerGroup_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "customerGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customerGroupMembership" ADD CONSTRAINT "customerGroupMembership_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customerGroupMembership" ADD CONSTRAINT "customerGroupMembership_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "customerGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
