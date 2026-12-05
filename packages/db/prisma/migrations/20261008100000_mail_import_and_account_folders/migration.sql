BEGIN;
ALTER TABLE "emailMessage" ADD COLUMN     "originalRfcMessageId" TEXT;

ALTER TABLE "mailImportJob" ADD COLUMN     "cancelRequested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "storageDeletedAt" TIMESTAMP(3);

CREATE TABLE "mailImportEntry" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "entryKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rfcMessageId" TEXT,
    "messageId" TEXT,
    "error" TEXT,
    "size" BIGINT,
    "ordinal" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailImportEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mailImportEntry_jobId_status_idx" ON "mailImportEntry"("jobId", "status");

CREATE UNIQUE INDEX "mailImportEntry_jobId_entryKey_key" ON "mailImportEntry"("jobId", "entryKey");

ALTER TABLE "emailMessageSync" ADD CONSTRAINT "emailMessageSync_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "mailboxAccountFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mailImportEntry" ADD CONSTRAINT "mailImportEntry_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "mailImportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

WITH first_oauth AS (
    SELECT DISTINCT ON ("userId") "id", "userId", "scope"
    FROM "account"
    WHERE "providerId" = 'google'
    ORDER BY "userId", "createdAt", "id"
), legacy AS (
    SELECT a."id" AS "oauthId", a."userId", s."status", s."lastSyncedAt", s."lastError", s."retryAfter", s."autoCreate",
           lower(coalesce(substring(s."cursor" FROM '"mailbox"[[:space:]]*:[[:space:]]*"([^"[:space:]]+)"'), u."email")) AS "email"
    FROM first_oauth a
    JOIN "mailboxSync" s ON s."userId" = a."userId" AND s."source" = 'gmail'
    JOIN "user" u ON u."id" = a."userId"
    WHERE a."scope" LIKE '%https://www.googleapis.com/auth/gmail.readonly%'
)
INSERT INTO "mailboxAccount" ("id", "userId", "provider", "email", "label", "enabled", "oauthAccountId", "legacyDefault", "imapPort", "imapSecure", "smtpPort", "smtpSecure", "status", "lastSyncedAt", "lastError", "retryAfter", "autoCreate", "version", "createdAt", "updatedAt")
SELECT 'legacy-gmail-' || md5("oauthId"), "userId", 'GMAIL', "email", '', true, "oauthId", true, 993, true, 465, true, "status", "lastSyncedAt", "lastError", "retryAfter", "autoCreate", 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM legacy
ON CONFLICT DO NOTHING;

UPDATE "mailboxSync" s
SET "mailboxAccountId" = a."id"
FROM "mailboxAccount" a
WHERE s."userId" = a."userId" AND s."source" = 'gmail' AND s."mailboxAccountId" IS NULL
  AND a."provider" = 'GMAIL' AND a."legacyDefault" = true AND a."oauthAccountId" IS NOT NULL;

UPDATE "emailMessageSync" s
SET "mailboxAccountId" = a."id"
FROM "mailboxAccount" a
WHERE s."userId" = a."userId" AND s."source" = 'gmail' AND s."mailboxAccountId" IS NULL
  AND a."provider" = 'GMAIL' AND a."legacyDefault" = true
  AND (s."mailboxAddress" IS NULL OR lower(s."mailboxAddress") = a."email");
COMMIT;
