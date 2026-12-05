ALTER TABLE "mailFolderIdentityHold"
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'OPEN',
  ADD COLUMN "resolvedAt" TIMESTAMP(3),
  ADD COLUMN "resolvedByUserId" TEXT,
  ADD COLUMN "resolutionAction" TEXT,
  ADD COLUMN "resolutionNote" TEXT,
  ADD COLUMN "resolutionDigest" TEXT;

CREATE INDEX "mailFolderIdentityHold_status_idx" ON "mailFolderIdentityHold"("status");

ALTER TABLE "mailFolderIdentityHold"
  ADD CONSTRAINT "mailFolderIdentityHold_resolution_check" CHECK (
    (
      "status" = 'OPEN'
      AND "resolvedAt" IS NULL
      AND "resolvedByUserId" IS NULL
      AND "resolutionAction" IS NULL
      AND "resolutionNote" IS NULL
      AND "resolutionDigest" IS NULL
    )
    OR (
      "status" = 'RESOLVED'
      AND "resolvedAt" IS NOT NULL
      AND "resolvedByUserId" IS NOT NULL
      AND "resolutionAction" IN ('SKIP_CONFLICT', 'ADOPT_UIDVALIDITY')
      AND "resolutionNote" IS NOT NULL
      AND length(btrim("resolutionNote")) BETWEEN 1 AND 2000
    )
  );

UPDATE "mailFolderIdentityHold" SET "status" = 'OPEN' WHERE "status" IS NULL;
