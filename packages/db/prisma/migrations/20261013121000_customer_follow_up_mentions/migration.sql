CREATE TABLE "customerFollowUpMention" (
  "id" TEXT NOT NULL,
  "activityId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customerFollowUpMention_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customerFollowUpMention_activityId_userId_key" ON "customerFollowUpMention"("activityId", "userId");
CREATE INDEX "customerFollowUpMention_userId_readAt_createdAt_idx" ON "customerFollowUpMention"("userId", "readAt", "createdAt");
