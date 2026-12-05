ALTER TABLE "mailFolderIdentityHold"
  ADD COLUMN "mailboxAccountId" TEXT,
  ADD COLUMN "providerMessageId" TEXT,
  ADD COLUMN "identityKey" TEXT;

ALTER TABLE "mailFolderIdentityHold" ADD CONSTRAINT "mailFolderIdentityHold_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mailFolderIdentityHold" ALTER COLUMN "uidValidity" DROP NOT NULL;

ALTER TABLE "mailFolderIdentityHold" DROP CONSTRAINT "mailFolderIdentityHold_folder_check";
ALTER TABLE "mailFolderIdentityHold" DROP CONSTRAINT "mailFolderIdentityHold_uid_check";

ALTER TABLE "mailFolderIdentityHold"
  ADD CONSTRAINT "mailFolderIdentityHold_target_check" CHECK (
    (
      (("mailboxFolderId" IS NOT NULL)::int) +
      (("legacyFolderId" IS NOT NULL)::int) +
      (("mailboxAccountId" IS NOT NULL)::int)
    ) = 1
  );

ALTER TABLE "mailFolderIdentityHold"
  ADD CONSTRAINT "mailFolderIdentityHold_shape_check" CHECK (
    (
      "mailboxAccountId" IS NOT NULL
      AND "uid" IS NULL
      AND "uidValidity" IS NULL
      AND "observedUidValidity" IS NULL
      AND "identityKey" IS NOT NULL
      AND length("identityKey") > 0
      AND "providerMessageId" IS NOT NULL
      AND length("providerMessageId") > 0
    )
    OR (
      "mailboxAccountId" IS NULL
      AND "uidValidity" IS NOT NULL
      AND length("uidValidity") > 0
      AND (
        (
          "reason" = 'UIDVALIDITY_CHANGED'
          AND "uid" IS NULL
          AND "observedUidValidity" IS NOT NULL
          AND length("observedUidValidity") > 0
          AND "uidValidity" <> "observedUidValidity"
        )
        OR (
          "reason" <> 'UIDVALIDITY_CHANGED'
          AND "uid" IS NOT NULL
          AND "uid" > 0
          AND "observedUidValidity" IS NULL
        )
      )
    )
  );

CREATE UNIQUE INDEX "mailFolderIdentityHold_mailboxAccountId_key" ON "mailFolderIdentityHold"("mailboxAccountId");

ALTER TABLE "mailFolderIdentityHold" DROP CONSTRAINT "mailFolderIdentityHold_resolution_check";

ALTER TABLE "mailFolderIdentityHold"
  ADD CONSTRAINT "mailFolderIdentityHold_resolution_check" CHECK (
    (
      "status" = 'OPEN'
      AND "resolvedAt" IS NULL
      AND "resolvedByUserId" IS NULL
      AND "resolutionAction" IS NULL
      AND "resolutionNote" IS NULL
      AND "resolutionDigest" IS NULL
    )
    OR (
      "status" = 'RESOLVED'
      AND "resolvedAt" IS NOT NULL
      AND "resolvedByUserId" IS NOT NULL
      AND "resolutionAction" IN ('SKIP_CONFLICT', 'ADOPT_UIDVALIDITY', 'SKIP_MESSAGE')
      AND "resolutionNote" IS NOT NULL
      AND length(btrim("resolutionNote")) BETWEEN 1 AND 2000
    )
  );

CREATE TABLE "mailIngestSkip" (
  "id" TEXT NOT NULL,
  "mailboxAccountId" TEXT NOT NULL,
  "identityKey" TEXT NOT NULL,
  "providerMessageId" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mailIngestSkip_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailIngestSkip_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "mailIngestSkip_mailboxAccountId_identityKey_key" ON "mailIngestSkip"("mailboxAccountId", "identityKey");
