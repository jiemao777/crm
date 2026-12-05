BEGIN;

ALTER TABLE "company" ADD COLUMN "followingVersion" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "customerFollower" (
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "grantedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customerFollower_pkey" PRIMARY KEY ("companyId", "userId")
);

CREATE INDEX "customerFollower_userId_createdAt_idx" ON "customerFollower"("userId", "createdAt");

ALTER TABLE "customerFollower" ADD CONSTRAINT "customerFollower_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customerFollower" ADD CONSTRAINT "customerFollower_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "customerFollower" ("companyId", "userId", "createdAt")
SELECT "id", "ownerId", "createdAt" FROM "company"
WHERE "ownerId" IS NOT NULL AND "poolState" = 'PRIVATE';

ALTER TABLE "company" ADD CONSTRAINT "company_followingVersion_check" CHECK ("followingVersion" >= 0);

COMMIT;
