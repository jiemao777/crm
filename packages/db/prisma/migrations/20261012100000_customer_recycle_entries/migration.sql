CREATE TABLE "customerRecycleEntry" (
    "companyId" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "customerRecycleEntry_pkey" PRIMARY KEY ("companyId"),
    CONSTRAINT "customerRecycleEntry_version_check" CHECK ("version" > 0),
    CONSTRAINT "customerRecycleEntry_actor_check" CHECK (length("deletedById") BETWEEN 1 AND 100 AND "deletedById" = btrim("deletedById", E' \t\r\n')),
    CONSTRAINT "customerRecycleEntry_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "customerRecycleEntry_deletedAt_companyId_idx" ON "customerRecycleEntry"("deletedAt", "companyId");
CREATE INDEX "customerRecycleEntry_deletedById_deletedAt_companyId_idx" ON "customerRecycleEntry"("deletedById", "deletedAt", "companyId");
