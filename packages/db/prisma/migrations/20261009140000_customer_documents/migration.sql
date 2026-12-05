BEGIN;

CREATE TYPE "CustomerDocumentStatus" AS ENUM ('PENDING', 'READY', 'DELETING', 'DELETED');

CREATE TABLE "customerDocument" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "name" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "status" "CustomerDocumentStatus" NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "customerDocument_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "customerDocument_byteSize_check" CHECK ("byteSize" >= 0),
    CONSTRAINT "customerDocument_version_check" CHECK ("version" > 0),
    CONSTRAINT "customerDocument_sha256_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "customerDocument_name_check" CHECK (length(btrim("name")) > 0),
    CONSTRAINT "customerDocument_storageKey_check" CHECK (length(btrim("storageKey")) > 0),
    CONSTRAINT "customerDocument_deletedAt_check" CHECK (("status" = 'DELETED') = ("deletedAt" IS NOT NULL))
);

CREATE UNIQUE INDEX "customerDocument_storageKey_key" ON "customerDocument"("storageKey");
CREATE INDEX "customerDocument_companyId_status_createdAt_id_idx" ON "customerDocument"("companyId", "status", "createdAt", "id");
CREATE INDEX "customerDocument_status_updatedAt_id_idx" ON "customerDocument"("status", "updatedAt", "id");

COMMIT;
