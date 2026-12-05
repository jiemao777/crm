CREATE INDEX CONCURRENTLY "emailMessage_sentAt_threadId_id_idx" ON "emailMessage"("sentAt" DESC, "threadId" DESC, "id" DESC);
