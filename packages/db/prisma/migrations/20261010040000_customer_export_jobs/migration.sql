CREATE TYPE "CustomerExportJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELED');

CREATE TABLE "customerExportJob" (
    "id" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "configuration" JSONB NOT NULL,
    "status" "CustomerExportJobStatus" NOT NULL DEFAULT 'QUEUED',
    "total" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "resultStorageKey" TEXT,
    "resultSha256" TEXT,
    "resultByteSize" BIGINT,
    "failureCode" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerExportJob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerExportJob_values_check" CHECK (
        length(trim("name")) BETWEEN 1 AND 100
        AND length(trim("requestId")) BETWEEN 1 AND 100
        AND "inputHash" ~ '^[0-9a-f]{64}$'
        AND jsonb_typeof("configuration") = 'object'
        AND "total" > 0 AND "attempts" >= 0
    ),
    CONSTRAINT "customerExportJob_lease_check" CHECK (
        ("status" = 'RUNNING' AND "leaseToken" IS NOT NULL AND length(trim("leaseToken")) > 0 AND "leaseExpiresAt" IS NOT NULL)
        OR ("status" <> 'RUNNING' AND "leaseToken" IS NULL AND "leaseExpiresAt" IS NULL)
    ),
    CONSTRAINT "customerExportJob_result_check" CHECK (
        ("status" = 'COMPLETED' AND "resultStorageKey" IS NOT NULL
            AND "resultStorageKey" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
            AND "resultSha256" IS NOT NULL AND "resultSha256" ~ '^[0-9a-f]{64}$'
            AND "resultByteSize" IS NOT NULL AND "resultByteSize" > 0 AND "completedAt" IS NOT NULL)
        OR ("status" <> 'COMPLETED' AND "resultStorageKey" IS NULL AND "resultSha256" IS NULL AND "resultByteSize" IS NULL AND "completedAt" IS NULL)
    ),
    CONSTRAINT "customerExportJob_failure_check" CHECK (
        ("status" = 'FAILED' AND "failureCode" IS NOT NULL AND length(trim("failureCode")) > 0)
        OR ("status" <> 'FAILED' AND "failureCode" IS NULL)
    )
);

CREATE TABLE "customerExportJobItem" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "companyId" TEXT NOT NULL,
    CONSTRAINT "customerExportJobItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerExportJobItem_values_check" CHECK ("ordinal" >= 0 AND length(trim("companyId")) > 0)
);

CREATE UNIQUE INDEX "customerExportJob_createdById_requestId_key" ON "customerExportJob"("createdById", "requestId");
CREATE INDEX "customerExportJob_createdById_createdAt_id_idx" ON "customerExportJob"("createdById", "createdAt", "id");
CREATE INDEX "customerExportJob_status_leaseExpiresAt_createdAt_idx" ON "customerExportJob"("status", "leaseExpiresAt", "createdAt");
CREATE UNIQUE INDEX "customerExportJobItem_jobId_ordinal_key" ON "customerExportJobItem"("jobId", "ordinal");
CREATE UNIQUE INDEX "customerExportJobItem_jobId_companyId_key" ON "customerExportJobItem"("jobId", "companyId");

ALTER TABLE "customerExportJob" ADD CONSTRAINT "customerExportJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customerExportJobItem" ADD CONSTRAINT "customerExportJobItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "customerExportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
