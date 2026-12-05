ALTER TABLE "emailMessageSync" ADD COLUMN "providerMissingAt" TIMESTAMP(3);

ALTER TABLE "mailboxAccountFolder" ADD COLUMN "providerId" TEXT;
ALTER TABLE "mailboxAccountFolder" ADD COLUMN "name" TEXT;

CREATE UNIQUE INDEX "mailboxAccountFolder_mailboxAccountId_providerId_key" ON "mailboxAccountFolder"("mailboxAccountId", "providerId");

CREATE TABLE "emailMessageSyncLabel" (
    "syncId" TEXT NOT NULL,
    "folderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emailMessageSyncLabel_pkey" PRIMARY KEY ("syncId","folderId")
);

CREATE INDEX "emailMessageSyncLabel_folderId_idx" ON "emailMessageSyncLabel"("folderId");

ALTER TABLE "emailMessageSyncLabel" ADD CONSTRAINT "emailMessageSyncLabel_syncId_fkey" FOREIGN KEY ("syncId") REFERENCES "emailMessageSync"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "emailMessageSyncLabel" ADD CONSTRAINT "emailMessageSyncLabel_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "mailboxAccountFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
