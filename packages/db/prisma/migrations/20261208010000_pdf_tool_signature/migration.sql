-- CreateTable
CREATE TABLE "pdfToolSignature" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "pdfToolSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pdfToolSignature_storageKey_key" ON "pdfToolSignature"("storageKey");

-- CreateIndex
CREATE INDEX "pdfToolSignature_organizationId_ownerId_createdAt_idx" ON "pdfToolSignature"("organizationId", "ownerId", "createdAt");

-- AddForeignKey
ALTER TABLE "pdfToolSignature" ADD CONSTRAINT "pdfToolSignature_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
