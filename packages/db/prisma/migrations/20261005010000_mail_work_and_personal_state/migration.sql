ALTER TABLE "emailMessage" ADD COLUMN "replyTo" JSONB, ADD COLUMN "autoResponse" BOOLEAN NOT NULL DEFAULT false;
CREATE TYPE "MailWorkStatus" AS ENUM ('NEEDS_REPLY','WAITING','DONE');
CREATE TABLE "mailPersonalState" (
 "userId" TEXT NOT NULL, "messageId" TEXT NOT NULL, "isRead" BOOLEAN NOT NULL, "starred" BOOLEAN NOT NULL, "deletedAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "mailPersonalState_pkey" PRIMARY KEY ("userId","messageId"),
 CONSTRAINT "mailPersonalState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "mailPersonalState_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "emailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "mailPersonalState_userId_deletedAt_isRead_idx" ON "mailPersonalState"("userId","deletedAt","isRead");
CREATE TABLE "mailWork" (
 "threadId" TEXT NOT NULL, "ownerId" TEXT, "status" "MailWorkStatus" NOT NULL DEFAULT 'NEEDS_REPLY', "version" INTEGER NOT NULL DEFAULT 0,
 "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "manualAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "lastInboundAt" TIMESTAMP(3), "lastInboundId" TEXT, "snoozedUntil" TIMESTAMP(3), "followUpAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "mailWork_pkey" PRIMARY KEY ("threadId"),
 CONSTRAINT "mailWork_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "emailThread"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "mailWork_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "mailWork_ownerId_status_snoozedUntil_followUpAt_idx" ON "mailWork"("ownerId","status","snoozedUntil","followUpAt");
CREATE TABLE "mailWorkEvent" (
 "id" TEXT NOT NULL, "threadId" TEXT NOT NULL, "kind" TEXT NOT NULL, "actorId" TEXT, "messageId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "mailWorkEvent_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "mailWorkEvent_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "mailWork"("threadId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "mailWorkEvent_threadId_createdAt_idx" ON "mailWorkEvent"("threadId","createdAt");
