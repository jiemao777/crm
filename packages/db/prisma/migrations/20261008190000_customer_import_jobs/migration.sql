BEGIN;
CREATE TYPE "CustomerImportJobStatus" AS ENUM ('READY', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELED');
CREATE TYPE "CustomerImportRowStatus" AS ENUM ('PENDING', 'IMPORTED', 'FAILED');
CREATE TABLE "customerImportJob" (
  "id" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "inputHash" TEXT NOT NULL,
  "headers" TEXT[] NOT NULL,
  "status" "CustomerImportJobStatus" NOT NULL DEFAULT 'READY',
  "leaseToken" TEXT,
  "leaseExpiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerImportJob_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "customerImportRow" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "recordNumber" INTEGER NOT NULL,
  "data" JSONB,
  "rawValues" TEXT[] NOT NULL,
  "errors" TEXT[] NOT NULL,
  "status" "CustomerImportRowStatus" NOT NULL DEFAULT 'PENDING',
  "agentEventsDispatched" BOOLEAN NOT NULL DEFAULT false,
  "companyId" TEXT,
  "contactId" TEXT,
  "contactCreated" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerImportRow_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customerImportRow_recordNumber_check" CHECK ("recordNumber" > 0)
);
CREATE UNIQUE INDEX "customerImportJob_createdById_requestId_key" ON "customerImportJob"("createdById", "requestId");
CREATE INDEX "customerImportJob_createdById_createdAt_idx" ON "customerImportJob"("createdById", "createdAt");
CREATE UNIQUE INDEX "customerImportRow_jobId_recordNumber_key" ON "customerImportRow"("jobId", "recordNumber");
CREATE INDEX "customerImportRow_jobId_status_idx" ON "customerImportRow"("jobId", "status");
ALTER TABLE "customerImportRow" ADD CONSTRAINT "customerImportRow_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "customerImportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "company" ADD COLUMN "importRowId" TEXT;
CREATE UNIQUE INDEX "company_importRowId_key" ON "company"("importRowId");
ALTER TABLE "company" ADD CONSTRAINT "company_importRowId_fkey" FOREIGN KEY ("importRowId") REFERENCES "customerImportRow"("id") ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;
