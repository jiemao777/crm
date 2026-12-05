ALTER TABLE "emailDraft" ADD COLUMN "editorDocument" JSONB, ADD COLUMN "bodyHtml" TEXT, ADD COLUMN "composeMode" TEXT NOT NULL DEFAULT 'NEW', ADD COLUMN "originMessageId" TEXT;
ALTER TABLE "emailDraftAttachment" ADD COLUMN "contentId" TEXT;
ALTER TABLE "emailSendAttemptAttachment" ADD COLUMN "contentId" TEXT;
CREATE TYPE "MailTemplateScope" AS ENUM ('PERSONAL', 'TEAM');
CREATE TABLE "mailSignature" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "document" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mailSignature_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailSignature_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mailSignature_userId_key" ON "mailSignature"("userId");
CREATE TABLE "mailTemplate" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "scope" "MailTemplateScope" NOT NULL DEFAULT 'PERSONAL',
  "name" TEXT NOT NULL,
  "subject" TEXT NOT NULL DEFAULT '',
  "document" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mailTemplate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "mailTemplate_userId_scope_updatedAt_idx" ON "mailTemplate"("userId", "scope", "updatedAt");
CREATE INDEX "mailTemplate_scope_updatedAt_idx" ON "mailTemplate"("scope", "updatedAt");
CREATE TABLE "mailLibraryAsset" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "scope" "MailTemplateScope" NOT NULL DEFAULT 'PERSONAL',
  "filename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "content" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mailLibraryAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailLibraryAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "mailLibraryAsset_userId_scope_idx" ON "mailLibraryAsset"("userId", "scope");
