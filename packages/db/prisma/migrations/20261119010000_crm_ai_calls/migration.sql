CREATE TABLE "crmAiCall" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "task" VARCHAR(24) NOT NULL,
    "succeeded" BOOLEAN NOT NULL,
    "provider" VARCHAR(100),
    "modelId" VARCHAR(200),
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crmAiCall_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crmAiCall_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "crmAiCall_userId_occurredAt_idx" ON "crmAiCall"("userId", "occurredAt" DESC);
