BEGIN;

CREATE TYPE "CustomerHistoryKind" AS ENUM ('COMPANY_EDIT', 'CONTACT_CREATE');

CREATE TABLE "customerHistoryEvent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "CustomerHistoryKind" NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT,
    "contactId" TEXT,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customerHistoryEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerHistoryEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customerHistoryEvent_changes_check" CHECK (jsonb_typeof("changes") = 'array' AND jsonb_array_length("changes") BETWEEN 1 AND 50),
    CONSTRAINT "customerHistoryEvent_contact_kind_check" CHECK (("kind" = 'COMPANY_EDIT' AND "contactId" IS NULL) OR ("kind" = 'CONTACT_CREATE' AND "contactId" IS NOT NULL))
);

CREATE INDEX "customerHistoryEvent_companyId_createdAt_id_idx" ON "customerHistoryEvent"("companyId", "createdAt", "id");
CREATE INDEX "customerHistoryEvent_companyId_kind_createdAt_id_idx" ON "customerHistoryEvent"("companyId", "kind", "createdAt", "id");

COMMIT;
