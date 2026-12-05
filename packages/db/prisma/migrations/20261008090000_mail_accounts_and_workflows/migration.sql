BEGIN;
CREATE TYPE "MailSendJobStatus" AS ENUM ('PENDING', 'RUNNING', 'SENT', 'FAILED', 'REVIEW', 'CANCELED', 'BLOCKED');

ALTER TABLE "mailboxSync" ADD COLUMN     "mailboxAccountId" TEXT;

ALTER TABLE "emailMessageSync" ADD COLUMN     "folderId" TEXT,
ADD COLUMN     "mailboxAccountId" TEXT;

ALTER TABLE "emailDraft" ADD COLUMN     "senderAccountId" TEXT,
ADD COLUMN     "senderAliasId" TEXT,
ADD COLUMN     "trackingRequested" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "emailSendAttempt" ADD COLUMN     "senderAccountId" TEXT,
ADD COLUMN     "senderAliasId" TEXT;

ALTER TABLE "mailPersonalState" ADD COLUMN     "folderId" TEXT,
ADD COLUMN     "notificationsMuted" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "mailPreference" (
    "userId" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailPreference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "mailQuickText" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mailboxAccountId" TEXT,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailQuickText_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailboxAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "legacyZohoMailboxId" TEXT,
    "oauthAccountId" TEXT,
    "legacyDefault" BOOLEAN NOT NULL DEFAULT false,
    "imapHost" TEXT,
    "imapPort" INTEGER NOT NULL DEFAULT 993,
    "imapSecure" BOOLEAN NOT NULL DEFAULT true,
    "smtpHost" TEXT,
    "smtpPort" INTEGER NOT NULL DEFAULT 465,
    "smtpSecure" BOOLEAN NOT NULL DEFAULT true,
    "encryptedPassword" TEXT,
    "status" "GoogleSyncStatus" NOT NULL DEFAULT 'IDLE',
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "retryAfter" TIMESTAMP(3),
    "autoCreate" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailboxAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailboxAlias" (
    "id" TEXT NOT NULL,
    "mailboxAccountId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "displayName" TEXT NOT NULL DEFAULT '',
    "verifiedAt" TIMESTAMP(3),
    "verificationHash" TEXT,
    "verificationExpiresAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailboxAlias_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailboxAccountGrant" (
    "id" TEXT NOT NULL,
    "mailboxAccountId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "canRead" BOOLEAN NOT NULL DEFAULT false,
    "canSend" BOOLEAN NOT NULL DEFAULT false,
    "canDownload" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailboxAccountGrant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailboxAccountFolder" (
    "id" TEXT NOT NULL,
    "mailboxAccountId" TEXT NOT NULL,
    "kind" "ZohoMailboxFolderKind" NOT NULL,
    "path" TEXT NOT NULL,
    "uidValidity" TEXT,
    "lastUid" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailboxAccountFolder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailFolder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "mailboxAccountId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailFolder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailLabel" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'blue',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailLabel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailLabelMessage" (
    "userId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mailLabelMessage_pkey" PRIMARY KEY ("labelId","messageId")
);

CREATE TABLE "mailRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mailboxAccountId" TEXT,
    "name" TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'INCOMING',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "match" TEXT NOT NULL DEFAULT 'ALL',
    "conditions" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "stopProcessing" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailBlacklist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mailboxAccountId" TEXT,
    "kind" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailBlacklist_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailSendJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "bulkId" TEXT,
    "status" "MailSendJobStatus" NOT NULL DEFAULT 'PENDING',
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "contentVersion" TEXT NOT NULL,
    "attachmentIds" JSONB NOT NULL,
    "expectedSender" TEXT NOT NULL,
    "permissions" JSONB NOT NULL,
    "leaseId" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "attemptId" TEXT,
    "lastError" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailSendJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailBulkJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceDraftId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "intervalSeconds" INTEGER NOT NULL DEFAULT 30,
    "nextSendAt" TIMESTAMP(3),
    "stopOnError" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailBulkJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailImportJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mailboxAccountId" TEXT,
    "filename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "size" BIGINT NOT NULL,
    "format" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "total" INTEGER NOT NULL DEFAULT 0,
    "imported" INTEGER NOT NULL DEFAULT 0,
    "duplicates" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "failures" JSONB NOT NULL,
    "leaseId" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "lastError" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailImportJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailTracking" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "recipients" JSONB NOT NULL,
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "firstOpenedAt" TIMESTAMP(3),
    "lastOpenedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mailTracking_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailTrackingEvent" (
    "id" TEXT NOT NULL,
    "trackingId" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientHash" TEXT,
    "country" TEXT,

    CONSTRAINT "mailTrackingEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mailQuickText_userId_mailboxAccountId_updatedAt_idx" ON "mailQuickText"("userId", "mailboxAccountId", "updatedAt");

CREATE UNIQUE INDEX "mailboxAccount_legacyZohoMailboxId_key" ON "mailboxAccount"("legacyZohoMailboxId");

CREATE UNIQUE INDEX "mailboxAccount_oauthAccountId_key" ON "mailboxAccount"("oauthAccountId");

CREATE INDEX "mailboxAccount_enabled_status_retryAfter_idx" ON "mailboxAccount"("enabled", "status", "retryAfter");

CREATE UNIQUE INDEX "mailboxAccount_userId_provider_email_key" ON "mailboxAccount"("userId", "provider", "email");

CREATE UNIQUE INDEX "mailboxAlias_mailboxAccountId_email_key" ON "mailboxAlias"("mailboxAccountId", "email");

CREATE INDEX "mailboxAccountGrant_recipientId_idx" ON "mailboxAccountGrant"("recipientId");

CREATE UNIQUE INDEX "mailboxAccountGrant_mailboxAccountId_recipientId_key" ON "mailboxAccountGrant"("mailboxAccountId", "recipientId");

CREATE UNIQUE INDEX "mailboxAccountFolder_mailboxAccountId_path_key" ON "mailboxAccountFolder"("mailboxAccountId", "path");

CREATE INDEX "mailFolder_userId_parentId_idx" ON "mailFolder"("userId", "parentId");

CREATE UNIQUE INDEX "mailLabel_userId_name_key" ON "mailLabel"("userId", "name");

CREATE INDEX "mailLabelMessage_userId_messageId_idx" ON "mailLabelMessage"("userId", "messageId");

CREATE INDEX "mailRule_userId_direction_enabled_priority_idx" ON "mailRule"("userId", "direction", "enabled", "priority");

CREATE UNIQUE INDEX "mailBlacklist_userId_kind_value_key" ON "mailBlacklist"("userId", "kind", "value");

CREATE INDEX "mailSendJob_status_scheduledAt_leaseUntil_idx" ON "mailSendJob"("status", "scheduledAt", "leaseUntil");

CREATE INDEX "mailSendJob_userId_createdAt_idx" ON "mailSendJob"("userId", "createdAt");

CREATE INDEX "mailSendJob_draftId_status_idx" ON "mailSendJob"("draftId", "status");

CREATE INDEX "mailBulkJob_userId_createdAt_idx" ON "mailBulkJob"("userId", "createdAt");

CREATE INDEX "mailImportJob_status_createdAt_leaseUntil_idx" ON "mailImportJob"("status", "createdAt", "leaseUntil");

CREATE INDEX "mailImportJob_userId_createdAt_idx" ON "mailImportJob"("userId", "createdAt");

CREATE UNIQUE INDEX "mailTracking_attemptId_key" ON "mailTracking"("attemptId");

CREATE UNIQUE INDEX "mailTracking_token_key" ON "mailTracking"("token");

CREATE INDEX "mailTracking_userId_createdAt_idx" ON "mailTracking"("userId", "createdAt");

CREATE INDEX "mailTrackingEvent_trackingId_openedAt_idx" ON "mailTrackingEvent"("trackingId", "openedAt");

ALTER TABLE "mailboxSync" ADD CONSTRAINT "mailboxSync_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "emailMessageSync" ADD CONSTRAINT "emailMessageSync_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mailPersonalState" ADD CONSTRAINT "mailPersonalState_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "mailFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mailPreference" ADD CONSTRAINT "mailPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailQuickText" ADD CONSTRAINT "mailQuickText_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailboxAccount" ADD CONSTRAINT "mailboxAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailboxAccount" ADD CONSTRAINT "mailboxAccount_legacyZohoMailboxId_fkey" FOREIGN KEY ("legacyZohoMailboxId") REFERENCES "zohoMailbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mailboxAccount" ADD CONSTRAINT "mailboxAccount_oauthAccountId_fkey" FOREIGN KEY ("oauthAccountId") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mailboxAlias" ADD CONSTRAINT "mailboxAlias_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailboxAccountGrant" ADD CONSTRAINT "mailboxAccountGrant_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailboxAccountGrant" ADD CONSTRAINT "mailboxAccountGrant_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailboxAccountFolder" ADD CONSTRAINT "mailboxAccountFolder_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailFolder" ADD CONSTRAINT "mailFolder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailFolder" ADD CONSTRAINT "mailFolder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "mailFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mailLabel" ADD CONSTRAINT "mailLabel_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailLabelMessage" ADD CONSTRAINT "mailLabelMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailLabelMessage" ADD CONSTRAINT "mailLabelMessage_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "mailLabel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailLabelMessage" ADD CONSTRAINT "mailLabelMessage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailRule" ADD CONSTRAINT "mailRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailBlacklist" ADD CONSTRAINT "mailBlacklist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailSendJob" ADD CONSTRAINT "mailSendJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailSendJob" ADD CONSTRAINT "mailSendJob_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "emailDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailSendJob" ADD CONSTRAINT "mailSendJob_bulkId_fkey" FOREIGN KEY ("bulkId") REFERENCES "mailBulkJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mailBulkJob" ADD CONSTRAINT "mailBulkJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailImportJob" ADD CONSTRAINT "mailImportJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailTracking" ADD CONSTRAINT "mailTracking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailTracking" ADD CONSTRAINT "mailTracking_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "emailSendAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mailTrackingEvent" ADD CONSTRAINT "mailTrackingEvent_trackingId_fkey" FOREIGN KEY ("trackingId") REFERENCES "mailTracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
