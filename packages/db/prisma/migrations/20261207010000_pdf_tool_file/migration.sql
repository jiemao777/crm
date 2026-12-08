-- CreateTable
CREATE TABLE "pdfToolFile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "attachmentKind" TEXT,
    "sourceDocumentId" TEXT,
    "sourceSha256" TEXT,
    "parentId" TEXT,
    "edits" JSONB,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "pdfToolFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pdfToolFile_storageKey_key" ON "pdfToolFile"("storageKey");

-- CreateIndex
CREATE INDEX "pdfToolFile_organizationId_ownerId_deletedAt_id_idx" ON "pdfToolFile"("organizationId", "ownerId", "deletedAt", "id");

-- CreateIndex
CREATE INDEX "pdfToolFile_deletedAt_lastUsedAt_idx" ON "pdfToolFile"("deletedAt", "lastUsedAt");

-- CreateIndex
CREATE INDEX "pdfToolFile_parentId_idx" ON "pdfToolFile"("parentId");

-- AddForeignKey
ALTER TABLE "pdfToolFile" ADD CONSTRAINT "pdfToolFile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdfToolFile" ADD CONSTRAINT "pdfToolFile_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "pdfToolFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
