CREATE TABLE "customerFilingAdvice" (
 "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "threadId" TEXT NOT NULL REFERENCES "emailThread"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "sourceMessageId" TEXT NOT NULL REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "email" TEXT NOT NULL, "personName" TEXT, "companyName" TEXT NOT NULL, "domain" TEXT,
 "companyId" TEXT REFERENCES "company"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "contactId" TEXT REFERENCES "contact"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "trustLevel" TEXT NOT NULL, "trustRank" INTEGER NOT NULL DEFAULT 0, "evidence" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
 "notAcceptType" INTEGER NOT NULL DEFAULT 0, "notAcceptRemark" TEXT, "reviewedAt" TIMESTAMP(3),
 "lastContactAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "customerFilingAdvice_userId_threadId_email_key" ON "customerFilingAdvice"("userId", "threadId", "email");
CREATE INDEX "customerFilingAdvice_userId_status_lastContactAt_idx" ON "customerFilingAdvice"("userId", "status", "lastContactAt");
CREATE TABLE "customerFilingAdvicePreference" (
 "userId" TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE, "settings" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "customerMailTrailRebuild" (
 "id" TEXT PRIMARY KEY, "companyId" TEXT NOT NULL REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE, "status" TEXT NOT NULL DEFAULT 'QUEUED', "runToken" TEXT,
 "messageCount" INTEGER NOT NULL DEFAULT 0, "error" TEXT, "startedAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "customerMailTrailRebuild_companyId_userId_key" ON "customerMailTrailRebuild"("companyId", "userId");
CREATE INDEX "customerMailTrailRebuild_status_updatedAt_idx" ON "customerMailTrailRebuild"("status", "updatedAt");
CREATE TABLE "customerMailTrailEntry" (
 "id" TEXT PRIMARY KEY, "companyId" TEXT NOT NULL REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "messageId" TEXT NOT NULL REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "customerMailTrailEntry_companyId_userId_messageId_key" ON "customerMailTrailEntry"("companyId", "userId", "messageId");
CREATE INDEX "customerMailTrailEntry_companyId_userId_idx" ON "customerMailTrailEntry"("companyId", "userId");
