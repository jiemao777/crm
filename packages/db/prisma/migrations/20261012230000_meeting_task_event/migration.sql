ALTER TABLE "agentTask" ADD COLUMN "calendarEventId" TEXT;
CREATE INDEX "agentTask_calendarEventId_idx" ON "agentTask"("calendarEventId");
