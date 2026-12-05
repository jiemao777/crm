INSERT INTO "emailSendAttempt" ("id", "userId", "draftId", "messageId", "fromEmail", "snapshot", "outcome", "error", "startedAt", "resolution")
SELECT 'legacy-failed-' || d."id", d."userId", d."id", COALESCE(d."sentMessageId", 'legacy-failed-' || d."id" || '@crm.local'), d."sentFrom",
 jsonb_build_object('legacy', true, 'subject', d."subject", 'body', d."body", 'to', d."to", 'cc', d."cc", 'bcc', d."bcc", 'threadId', d."threadId", 'inReplyTo', d."inReplyTo", 'references', d."references"),
 'UNKNOWN'::"EmailSendOutcome", 'A legacy failed submission cannot prove non-delivery. Review before resending.', d."updatedAt", 'LEGACY_FAILED_REVIEW'
FROM "emailDraft" d WHERE d."status" = 'FAILED' AND d."currentAttemptId" IS NULL;
INSERT INTO "emailSendAttemptAttachment" ("id", "attemptId", "filename", "mimeType", "size", "content")
SELECT 'legacy-failed-' || f."id", a."id", f."filename", f."mimeType", f."size", f."content"
FROM "emailDraftAttachment" f JOIN "emailSendAttempt" a ON a."draftId" = f."draftId" WHERE a."resolution" = 'LEGACY_FAILED_REVIEW';
UPDATE "emailDraft" d SET "currentAttemptId" = a."id", "status" = 'SENDING', "lastError" = a."error"
FROM "emailSendAttempt" a WHERE a."draftId" = d."id" AND a."resolution" = 'LEGACY_FAILED_REVIEW';
CREATE UNIQUE INDEX "emailDraft_currentAttemptId_key" ON "emailDraft"("currentAttemptId");
ALTER TABLE "emailDraft" ADD CONSTRAINT "emailDraft_currentAttemptId_fkey" FOREIGN KEY ("currentAttemptId") REFERENCES "emailSendAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
