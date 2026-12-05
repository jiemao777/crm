BEGIN;
CREATE TYPE "CustomerTagScope" AS ENUM ('COMPANY', 'PRIVATE');
CREATE TABLE "customerTag" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "color" TEXT NOT NULL,
  "scope" "CustomerTagScope" NOT NULL,
  "ownerId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerTag_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customerTag_scope_owner_check" CHECK (("scope" = 'COMPANY' AND "ownerId" IS NULL) OR ("scope" = 'PRIVATE' AND "ownerId" IS NOT NULL))
);
CREATE TABLE "customerTagAssignment" (
  "companyId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customerTagAssignment_pkey" PRIMARY KEY ("companyId", "tagId")
);
CREATE INDEX "customerTag_scope_ownerId_idx" ON "customerTag"("scope", "ownerId");
CREATE INDEX "customerTagAssignment_tagId_idx" ON "customerTagAssignment"("tagId");
ALTER TABLE "customerTagAssignment" ADD CONSTRAINT "customerTagAssignment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customerTagAssignment" ADD CONSTRAINT "customerTagAssignment_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "customerTag"("id") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
