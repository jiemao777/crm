ALTER TABLE "mailAddressBookEntry" ADD COLUMN "phoneCode" VARCHAR(16) NOT NULL DEFAULT '', ADD COLUMN "phone" VARCHAR(80) NOT NULL DEFAULT '', ADD COLUMN "notes" VARCHAR(4000) NOT NULL DEFAULT '';
CREATE TABLE "mailResearchSource" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "email" VARCHAR(320) NOT NULL,
 "companyName" VARCHAR(200) NOT NULL DEFAULT '', "country" VARCHAR(100) NOT NULL DEFAULT '',
 "phoneCode" VARCHAR(16) NOT NULL DEFAULT '', "phone" VARCHAR(80) NOT NULL DEFAULT '',
 "contactEmail" VARCHAR(320) NOT NULL DEFAULT '', "website" VARCHAR(2000) NOT NULL DEFAULT '',
 "version" INTEGER NOT NULL DEFAULT 1, "requestId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'running',
 "result" JSONB, "error" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "mailResearchSource_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mailResearchSource_userId_email_key" ON "mailResearchSource"("userId", "email");
