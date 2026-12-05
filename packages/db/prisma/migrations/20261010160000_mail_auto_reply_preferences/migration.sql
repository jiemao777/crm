CREATE TABLE "mailAutoReplyPreference" (
  "mailboxAccountId" TEXT NOT NULL PRIMARY KEY,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "subject" TEXT NOT NULL DEFAULT '',
  "body" TEXT NOT NULL DEFAULT '',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mailAutoReplyPreference_mailboxAccountId_fkey" FOREIGN KEY ("mailboxAccountId") REFERENCES "mailboxAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "mailAutoReplyPreference_version_check" CHECK ("version" > 0),
  CONSTRAINT "mailAutoReplyPreference_subject_check" CHECK (length("subject") <= 255 AND "subject" !~ E'[\r\n]'),
  CONSTRAINT "mailAutoReplyPreference_body_check" CHECK (length("body") <= 10000),
  CONSTRAINT "mailAutoReplyPreference_enabled_content_check" CHECK (NOT "enabled" OR (length(btrim("subject")) > 0 AND length(btrim("body")) > 0))
);
