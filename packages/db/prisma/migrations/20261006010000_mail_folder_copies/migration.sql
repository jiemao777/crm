CREATE TABLE "emailMessageFolder" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "folderId" TEXT NOT NULL,
    "providerMessageId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "emailMessageFolder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "emailMessageFolder_messageId_folderId_key" ON "emailMessageFolder"("messageId", "folderId");
CREATE INDEX "emailMessageFolder_folderId_providerMessageId_idx" ON "emailMessageFolder"("folderId", "providerMessageId");
ALTER TABLE "emailMessageFolder" ADD CONSTRAINT "emailMessageFolder_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "emailMessageFolder" ADD CONSTRAINT "emailMessageFolder_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "zohoMailboxFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "emailMessageFolder" ("id", "messageId", "folderId", "providerMessageId")
SELECT 'legacy-folder-' || "id", "id", "zohoMailboxFolderId", "zohoMessageId" FROM "emailMessage"
WHERE "zohoMailboxFolderId" IS NOT NULL AND "zohoMessageId" IS NOT NULL;
