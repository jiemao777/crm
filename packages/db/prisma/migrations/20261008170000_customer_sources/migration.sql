BEGIN;
CREATE TYPE "CustomerSourceTarget" AS ENUM ('LEAD', 'CUSTOMER', 'DEAL');
CREATE TABLE "customerSource" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "targets" "CustomerSourceTarget"[] NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "position" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerSource_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customerSource_targets_check" CHECK (cardinality("targets") BETWEEN 1 AND 3),
  CONSTRAINT "customerSource_position_check" CHECK ("position" >= 0),
  CONSTRAINT "customerSource_version_check" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "customerSource_normalizedName_key" ON "customerSource"("normalizedName");
CREATE INDEX "customerSource_enabled_position_idx" ON "customerSource"("enabled", "position");
COMMIT;
