CREATE TABLE "mailProviderDraft" (
    "id" TEXT NOT NULL,
    "mailboxAccountId" TEXT NOT NULL,
    "draftId" TEXT,
    "remoteKey" TEXT NOT NULL,
    "messageId" TEXT,
    "folderPath" TEXT,
    "uidValidity" TEXT,
    "remoteUid" BIGINT,
    "localVersion" TEXT,
    CONSTRAINT "mailProviderDraft_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mailProviderDraft_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "mailProviderDraft_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "emailDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "mailProviderDraft_draftId_key" ON "mailProviderDraft"("draftId");
CREATE UNIQUE INDEX "mailProviderDraft_mailboxAccountId_remoteKey_key" ON "mailProviderDraft"("mailboxAccountId", "remoteKey");
