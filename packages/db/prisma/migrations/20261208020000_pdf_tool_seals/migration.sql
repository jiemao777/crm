CREATE TABLE "pdfToolSeal" (
    "id" TEXT PRIMARY KEY,
    "organizationId" TEXT NOT NULL REFERENCES "organization"("id") ON UPDATE CASCADE ON DELETE CASCADE,
    "name" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3)
);

CREATE UNIQUE INDEX "pdfToolSeal_storageKey_key" ON "pdfToolSeal"("storageKey");
CREATE INDEX "pdfToolSeal_organizationId_deletedAt_idx" ON "pdfToolSeal"("organizationId", "deletedAt");

CREATE TABLE "pdfToolSealLog" (
    "id" TEXT PRIMARY KEY,
    "organizationId" TEXT NOT NULL REFERENCES "organization"("id") ON UPDATE CASCADE ON DELETE CASCADE,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "sealId" TEXT NOT NULL,
    "sealName" TEXT NOT NULL,
    "sourceFileId" TEXT NOT NULL,
    "sourceFileName" TEXT NOT NULL,
    "outputFileId" TEXT NOT NULL,
    "outputFileName" TEXT NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "pdfToolSealLog_organizationId_createdAt_id_idx" ON "pdfToolSealLog"("organizationId", "createdAt", "id");
