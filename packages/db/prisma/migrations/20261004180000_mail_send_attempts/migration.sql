CREATE TYPE "EmailSendOutcome" AS ENUM ('SUBMITTING', 'ACCEPTED', 'REJECTED', 'PARTIAL', 'UNKNOWN', 'RELEASED');
ALTER TABLE "emailDraft" ADD COLUMN "currentAttemptId" TEXT;
CREATE TABLE "emailSendAttempt" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "draftId" TEXT REFERENCES "emailDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "messageId" TEXT NOT NULL UNIQUE,
  "fromEmail" TEXT,
  "mailboxId" TEXT,
  "mailboxHost" TEXT,
  "snapshot" JSONB NOT NULL,
  "outcome" "EmailSendOutcome" NOT NULL DEFAULT 'SUBMITTING',
  "accepted" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rejected" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "error" TEXT,
  "version" INTEGER NOT NULL DEFAULT 0,
  "resolution" TEXT,
  "evidenceMessageId" TEXT,
  "archivedThreadId" TEXT,
  "archivedAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3)
);
CREATE INDEX "emailSendAttempt_userId_startedAt_idx" ON "emailSendAttempt"("userId", "startedAt");
CREATE INDEX "emailSendAttempt_draftId_startedAt_idx" ON "emailSendAttempt"("draftId", "startedAt");
CREATE TABLE "emailSendAttemptAttachment" (
  "id" TEXT PRIMARY KEY,
  "attemptId" TEXT NOT NULL REFERENCES "emailSendAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "filename" TEXT NOT NULL,
  "mimeType" TEXT,
  "size" INTEGER NOT NULL,
  "content" BYTEA NOT NULL
);
CREATE INDEX "emailSendAttemptAttachment_attemptId_idx" ON "emailSendAttemptAttachment"("attemptId");
INSERT INTO "emailSendAttempt" ("id", "userId", "draftId", "messageId", "fromEmail", "snapshot", "outcome", "error", "startedAt", "finishedAt", "resolution")
SELECT 'legacy-' || d."id", d."userId", d."id", COALESCE(d."sentMessageId", 'legacy-' || d."id" || '@crm.local'), d."sentFrom",
 jsonb_build_object('legacy', true, 'subject', d."subject", 'body', d."body", 'to', d."to", 'cc', d."cc", 'bcc', d."bcc", 'threadId', d."threadId", 'inReplyTo', d."inReplyTo", 'references', d."references"),
 CASE WHEN d."status" = 'SENT' THEN 'ACCEPTED'::"EmailSendOutcome" ELSE 'UNKNOWN'::"EmailSendOutcome" END,
 CASE WHEN d."status" = 'SENDING' THEN 'Legacy submission needs manual verification; do not resend automatically.' ELSE NULL END,
 COALESCE(d."sentAt", d."updatedAt"), d."sentAt", 'LEGACY_IMPORT'
FROM "emailDraft" d WHERE d."status" IN ('SENDING', 'SENT');
UPDATE "emailDraft" d SET "currentAttemptId" = a."id" FROM "emailSendAttempt" a WHERE a."draftId" = d."id";
INSERT INTO "emailSendAttemptAttachment" ("id", "attemptId", "filename", "mimeType", "size", "content")
SELECT 'legacy-' || f."id", a."id", f."filename", f."mimeType", f."size", f."content"
FROM "emailDraftAttachment" f JOIN "emailSendAttempt" a ON a."draftId" = f."draftId";
