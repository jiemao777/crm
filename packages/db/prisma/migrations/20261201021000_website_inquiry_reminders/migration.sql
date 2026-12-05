BEGIN;

ALTER TABLE "websiteInquirySettings" ADD COLUMN "reminderRevision" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "websiteInquiryReminderRead" (
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "messageId" TEXT NOT NULL REFERENCES "websiteInquiry"("messageId") ON UPDATE CASCADE ON DELETE CASCADE,
  version INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId","messageId")
);

CREATE INDEX "websiteInquiryReminderRead_messageId_idx" ON "websiteInquiryReminderRead"("messageId");
CREATE INDEX "websiteInquiry_status_assignedAt_idx" ON "websiteInquiry"(status,"assignedAt");

COMMIT;
