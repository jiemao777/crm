BEGIN;
ALTER TABLE "accessTeam" ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "accessTeam" SET "updatedAt" = "createdAt";
ALTER TABLE "accessTeam" ALTER COLUMN "updatedAt" DROP DEFAULT;

CREATE INDEX "accessTeam_parentId_idx" ON "accessTeam"("parentId");

ALTER TABLE "accessTeam" ADD CONSTRAINT "accessTeam_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "accessTeam"("id") ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;
