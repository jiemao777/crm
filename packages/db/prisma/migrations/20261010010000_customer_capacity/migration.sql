BEGIN;
CREATE TYPE "CustomerCapacityOverflow" AS ENUM ('KEEP_OWNER', 'ASSIGN_USER', 'PUBLIC_POOL', 'REJECT');
CREATE TABLE "customerCapacitySettings" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "overflow" "CustomerCapacityOverflow" NOT NULL,
  "fallbackUserId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerCapacitySettings_values_check" CHECK ("version" > 0 AND (("overflow" = 'ASSIGN_USER' AND "fallbackUserId" IS NOT NULL AND LENGTH(BTRIM("fallbackUserId")) > 0) OR ("overflow" <> 'ASSIGN_USER' AND "fallbackUserId" IS NULL)))
);
CREATE TABLE "customerCapacityLimit" (
  "userId" TEXT NOT NULL PRIMARY KEY,
  "quantity" INTEGER,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerCapacityLimit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customerCapacityLimit_values_check" CHECK ("version" > 0 AND ("quantity" IS NULL OR "quantity" >= 0))
);
COMMIT;
