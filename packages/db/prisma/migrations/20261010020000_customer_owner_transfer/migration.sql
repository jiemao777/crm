BEGIN;
CREATE TYPE "CustomerResourceShareKind" AS ENUM ('ORDERS', 'MAIL', 'CALENDAR');
CREATE TABLE "customerResourceShare" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "companyId" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "kind" "CustomerResourceShareKind" NOT NULL,
  "grantedById" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerResourceShare_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customerResourceShare_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "customerResourceShare_companyId_recipientId_kind_key" ON "customerResourceShare"("companyId", "recipientId", "kind");
CREATE INDEX "customerResourceShare_recipientId_kind_idx" ON "customerResourceShare"("recipientId", "kind");
CREATE TABLE "customerOwnerTransferReceipt" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "requestId" UUID NOT NULL,
  "inputHash" TEXT NOT NULL CHECK ("inputHash" ~ '^[a-f0-9]{64}$'),
  "result" JSONB NOT NULL CHECK (jsonb_typeof("result") = 'object'),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "customerOwnerTransferReceipt_actorId_requestId_key" ON "customerOwnerTransferReceipt"("actorId", "requestId");
COMMIT;
