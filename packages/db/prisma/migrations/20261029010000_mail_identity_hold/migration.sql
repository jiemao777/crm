CREATE TABLE "mailFolderIdentityHold" (
  "id" TEXT NOT NULL,
  "mailboxFolderId" TEXT,
  "legacyFolderId" TEXT,
  "uidValidity" TEXT NOT NULL,
  "uid" INTEGER,
  "observedUidValidity" TEXT,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mailFolderIdentityHold_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailFolderIdentityHold_folder_check" CHECK (("mailboxFolderId" IS NOT NULL) <> ("legacyFolderId" IS NOT NULL)),
  CONSTRAINT "mailFolderIdentityHold_uid_check" CHECK (("reason" = 'UIDVALIDITY_CHANGED' AND "uid" IS NULL AND "observedUidValidity" IS NOT NULL AND length("observedUidValidity") > 0 AND "uidValidity" <> "observedUidValidity") OR ("reason" <> 'UIDVALIDITY_CHANGED' AND "uid" IS NOT NULL AND "uid" > 0 AND "observedUidValidity" IS NULL)),
  CONSTRAINT "mailFolderIdentityHold_reason_check" CHECK ("reason" IN ('IDENTITY_UNCERTAIN', 'CONTENT_CONFLICT', 'UIDVALIDITY_CHANGED')),
  CONSTRAINT "mailFolderIdentityHold_mailboxFolderId_fkey" FOREIGN KEY ("mailboxFolderId") REFERENCES "mailboxAccountFolder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "mailFolderIdentityHold_legacyFolderId_fkey" FOREIGN KEY ("legacyFolderId") REFERENCES "zohoMailboxFolder"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mailFolderIdentityHold_mailboxFolderId_key" ON "mailFolderIdentityHold"("mailboxFolderId");
CREATE UNIQUE INDEX "mailFolderIdentityHold_legacyFolderId_key" ON "mailFolderIdentityHold"("legacyFolderId");
CREATE TABLE "mailIdentityEvidence" (
  "holdId" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "digest" TEXT NOT NULL,
  "byteLength" INTEGER NOT NULL,
  "raw" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mailIdentityEvidence_pkey" PRIMARY KEY ("holdId"),
  CONSTRAINT "mailIdentityEvidence_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "mailFolderIdentityHold"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "mailIdentityEvidence_valid_check" CHECK ("version" = 'sha256-v1' AND "digest" ~ '^[a-f0-9]{64}$' AND "byteLength" > 0 AND "byteLength" <= 52428800 AND octet_length("raw") = "byteLength")
);
CREATE TABLE "mailSourceEvidence" (
  "syncId" TEXT NOT NULL,
  "digest" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "uid" INTEGER NOT NULL,
  "uidValidity" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "mailSourceEvidence_pkey" PRIMARY KEY ("syncId"),
  CONSTRAINT "mailSourceEvidence_syncId_fkey" FOREIGN KEY ("syncId") REFERENCES "emailMessageSync"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "mailSourceEvidence_valid_check" CHECK ("version" = 'sha256-v1' AND "uid" > 0 AND length("uidValidity") > 0 AND "digest" ~ '^[a-f0-9]{64}$')
);
CREATE FUNCTION "mail_normalize_message_id"(input TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT lower((regexp_replace(regexp_replace(coalesce(substring(regexp_replace(input COLLATE "und-x-icu", '^[[:space:]]+|[[:space:]]+$', '', 'g') from '<([^<>[:space:]]+)>'), substring(regexp_replace(input COLLATE "und-x-icu", '^[[:space:]]+|[[:space:]]+$', '', 'g') from '^[^[:space:]]+'), ''), '^<+', ''), '[>,;]+$', '')) COLLATE "und-x-icu");
$$;
CREATE INDEX "emailMessage_rfc_normalized_identity_idx" ON "emailMessage" ("mail_normalize_message_id"("rfcMessageId"));
CREATE INDEX "emailMessage_original_normalized_identity_idx" ON "emailMessage" ("mail_normalize_message_id"("originalRfcMessageId"));
