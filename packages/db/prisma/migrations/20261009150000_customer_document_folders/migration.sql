BEGIN;

CREATE TABLE "customerDocumentFolder" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerDocumentFolder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerDocumentFolder_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customerDocumentFolder_name_check" CHECK (length("name") BETWEEN 1 AND 255 AND "name" = btrim("name")),
    CONSTRAINT "customerDocumentFolder_version_check" CHECK ("version" > 0),
    CONSTRAINT "customerDocumentFolder_parent_check" CHECK ("parentId" IS NULL OR "parentId" <> "id")
);

CREATE UNIQUE INDEX "customerDocumentFolder_id_companyId_key" ON "customerDocumentFolder"("id", "companyId");
CREATE UNIQUE INDEX "customerDocumentFolder_companyId_parentId_name_key" ON "customerDocumentFolder"("companyId", "parentId", "name");
CREATE UNIQUE INDEX "customerDocumentFolder_root_name_key" ON "customerDocumentFolder"("companyId", "name") WHERE "parentId" IS NULL;
CREATE INDEX "customerDocumentFolder_companyId_parentId_createdAt_id_idx" ON "customerDocumentFolder"("companyId", "parentId", "createdAt", "id");
ALTER TABLE "customerDocumentFolder" ADD CONSTRAINT "customerDocumentFolder_parentId_companyId_fkey" FOREIGN KEY ("parentId", "companyId") REFERENCES "customerDocumentFolder"("id", "companyId") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "customerDocument" ADD COLUMN "folderId" TEXT;
ALTER TABLE "customerDocument" ADD CONSTRAINT "customerDocument_folderId_companyId_fkey" FOREIGN KEY ("folderId", "companyId") REFERENCES "customerDocumentFolder"("id", "companyId") ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT;
