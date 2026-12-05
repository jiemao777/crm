BEGIN;
CREATE TABLE "customerBusinessType" (
  "id" TEXT NOT NULL,
  "name" VARCHAR(32) NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerBusinessType_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "customerBusinessType_position_id_idx" ON "customerBusinessType"("position", "id");
ALTER TABLE "company" ADD COLUMN "businessTypeId" TEXT;
ALTER TABLE "company" ADD CONSTRAINT "company_businessTypeId_fkey" FOREIGN KEY ("businessTypeId") REFERENCES "customerBusinessType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
COMMIT;
