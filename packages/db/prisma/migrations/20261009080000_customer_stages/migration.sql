BEGIN;
CREATE TABLE "customerStage" (
  "id" TEXT NOT NULL,
  "name" VARCHAR(32) NOT NULL,
  "color" VARCHAR(7) NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerStage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "customerStage_position_id_idx" ON "customerStage"("position", "id");
ALTER TABLE "company" ADD COLUMN "customerStageId" TEXT;
ALTER TABLE "company" ADD CONSTRAINT "company_customerStageId_fkey" FOREIGN KEY ("customerStageId") REFERENCES "customerStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
