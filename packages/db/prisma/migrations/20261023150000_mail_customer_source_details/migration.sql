CREATE TABLE "customerSourceDetail" (
  "id" TEXT NOT NULL,
  "provider" VARCHAR(100) NOT NULL,
  "externalId" VARCHAR(200) NOT NULL,
  "name" VARCHAR(500) NOT NULL,
  "inactive" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerSourceDetail_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customerSourceDetail_provider_externalId_key" ON "customerSourceDetail"("provider", "externalId");
ALTER TABLE "company" ADD COLUMN "sourceDetailId" TEXT, ADD COLUMN "sourceDuplicateFlag" BOOLEAN;
ALTER TABLE "company" ADD CONSTRAINT "company_sourceDetailId_fkey" FOREIGN KEY ("sourceDetailId") REFERENCES "customerSourceDetail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
