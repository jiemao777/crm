CREATE TABLE "mailAddressBookEntry" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "scope" "MailTemplateScope" NOT NULL DEFAULT 'PERSONAL',
  "name" VARCHAR(200) NOT NULL,
  "email" VARCHAR(320) NOT NULL,
  "groupName" VARCHAR(100) NOT NULL DEFAULT '',
  "version" INTEGER NOT NULL DEFAULT 1,
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "mailAddressBookEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mailAddressBookEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "mailAddressBookEntry_userId_scope_deletedAt_idx" ON "mailAddressBookEntry"("userId", "scope", "deletedAt");
CREATE INDEX "mailAddressBookEntry_scope_groupName_deletedAt_idx" ON "mailAddressBookEntry"("scope", "groupName", "deletedAt");
CREATE INDEX "mailAddressBookEntry_email_idx" ON "mailAddressBookEntry"("email");
