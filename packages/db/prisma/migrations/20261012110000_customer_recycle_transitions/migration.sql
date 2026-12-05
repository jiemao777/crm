CREATE TABLE "customerRecycleState" (
  "companyId" TEXT NOT NULL PRIMARY KEY,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  CONSTRAINT "customerRecycleState_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "customerRecycleReceipt" (
  "actorId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "expectedVersion" INTEGER NOT NULL,
  "resultVersion" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customerRecycleReceipt_pkey" PRIMARY KEY ("actorId", "requestId"),
  CONSTRAINT "customerRecycleReceipt_operation_check" CHECK ("operation" IN ('RECYCLE', 'RESTORE')),
  CONSTRAINT "customerRecycleReceipt_version_check" CHECK ("expectedVersion" > 0 AND "expectedVersion" < 2147483647 AND "resultVersion" = "expectedVersion" + 1),
  CONSTRAINT "customerRecycleReceipt_request_check" CHECK ("requestId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
  CONSTRAINT "customerRecycleReceipt_identity_check" CHECK (
    length("actorId") BETWEEN 1 AND 100 AND "actorId" = btrim("actorId", E' \t\r\n')
    AND length("companyId") BETWEEN 1 AND 100 AND "companyId" = btrim("companyId", E' \t\r\n')
  )
);
CREATE INDEX "customerRecycleReceipt_companyId_createdAt_idx" ON "customerRecycleReceipt" ("companyId", "createdAt");
