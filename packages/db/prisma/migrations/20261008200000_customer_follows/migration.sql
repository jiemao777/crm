BEGIN;
CREATE TABLE "customerFollow" (
  "companyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customerFollow_pkey" PRIMARY KEY ("companyId", "userId"),
  CONSTRAINT "customerFollow_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customerFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "customerFollow_userId_createdAt_idx" ON "customerFollow"("userId", "createdAt");
COMMIT;
