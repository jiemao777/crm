BEGIN;
CREATE TYPE "CustomerPoolState" AS ENUM ('PRIVATE', 'PUBLIC');

CREATE TYPE "CustomerPoolEventKind" AS ENUM ('RELEASE', 'CLAIM', 'AUTO_RELEASE');

CREATE TYPE "CustomerPoolClaimPeriod" AS ENUM ('DAY', 'WEEK', 'MONTH', 'YEAR');

ALTER TABLE "company" ADD COLUMN     "poolEnteredAt" TIMESTAMP(3),
ADD COLUMN     "poolPreviousOwnerId" TEXT,
ADD COLUMN     "poolState" "CustomerPoolState" NOT NULL DEFAULT 'PRIVATE',
ADD COLUMN     "poolVersion" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "customerPoolSettings" (
    "id" TEXT NOT NULL,
    "cooldownEnabled" BOOLEAN NOT NULL,
    "cooldownDays" INTEGER,
    "showHistoricalDealsAfterClaim" BOOLEAN NOT NULL,
    "showContactsInPool" BOOLEAN NOT NULL,
    "releaseReasonRequired" BOOLEAN NOT NULL,
    "notificationLeadDays" INTEGER,
    "hideDisabledWhitelistMembers" BOOLEAN NOT NULL,
    "timezone" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerPoolSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customerPoolReason" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerPoolReason_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customerPoolClaimLimit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "period" "CustomerPoolClaimPeriod" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerPoolClaimLimit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customerPoolWhitelist" (
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customerPoolWhitelist_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "customerPoolEvent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "CustomerPoolEventKind" NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "previousOwnerId" TEXT,
    "nextOwnerId" TEXT,
    "reasonId" TEXT,
    "reasonName" VARCHAR(50),
    "ruleId" TEXT,
    "settingsVersion" INTEGER NOT NULL,
    "poolVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customerPoolEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "customerPoolReason_position_id_idx" ON "customerPoolReason"("position", "id");

CREATE UNIQUE INDEX "customerPoolClaimLimit_userId_key" ON "customerPoolClaimLimit"("userId");

CREATE INDEX "customerPoolEvent_actorId_kind_createdAt_idx" ON "customerPoolEvent"("actorId", "kind", "createdAt");

CREATE INDEX "customerPoolEvent_nextOwnerId_kind_createdAt_idx" ON "customerPoolEvent"("nextOwnerId", "kind", "createdAt");

CREATE INDEX "customerPoolEvent_companyId_createdAt_id_idx" ON "customerPoolEvent"("companyId", "createdAt", "id");

CREATE UNIQUE INDEX "customerPoolEvent_actorId_requestId_key" ON "customerPoolEvent"("actorId", "requestId");

CREATE UNIQUE INDEX "customerPoolEvent_companyId_poolVersion_key" ON "customerPoolEvent"("companyId", "poolVersion");

CREATE INDEX "company_poolState_poolEnteredAt_id_idx" ON "company"("poolState", "poolEnteredAt", "id");

ALTER TABLE "customerPoolClaimLimit" ADD CONSTRAINT "customerPoolClaimLimit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "customerPoolWhitelist" ADD CONSTRAINT "customerPoolWhitelist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "customerPoolEvent" ADD CONSTRAINT "customerPoolEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customerPoolEvent" ADD CONSTRAINT "customerPoolEvent_reasonId_fkey" FOREIGN KEY ("reasonId") REFERENCES "customerPoolReason"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "company" ADD CONSTRAINT "company_poolVersion_check" CHECK ("poolVersion" > 0);
ALTER TABLE "company" ADD CONSTRAINT "company_publicPool_state_check" CHECK ("poolState" <> 'PUBLIC' OR ("ownerId" IS NULL AND "poolEnteredAt" IS NOT NULL));
ALTER TABLE "customerPoolSettings" ADD CONSTRAINT "customerPoolSettings_values_check" CHECK ("version" > 0 AND ("cooldownDays" IS NULL OR "cooldownDays" > 0) AND (NOT "cooldownEnabled" OR "cooldownDays" IS NOT NULL) AND ("notificationLeadDays" IS NULL OR "notificationLeadDays" >= 0) AND LENGTH(BTRIM("timezone")) > 0);
ALTER TABLE "customerPoolReason" ADD CONSTRAINT "customerPoolReason_values_check" CHECK ("version" > 0 AND "position" >= 0 AND LENGTH(BTRIM("name")) > 0);
ALTER TABLE "customerPoolClaimLimit" ADD CONSTRAINT "customerPoolClaimLimit_values_check" CHECK ("quantity" > 0 AND "version" > 0);
ALTER TABLE "customerPoolEvent" ADD CONSTRAINT "customerPoolEvent_values_check" CHECK ("settingsVersion" > 0 AND "poolVersion" > 1 AND "requestHash" ~ '^[0-9a-f]{64}$' AND LENGTH(BTRIM("actorId")) > 0 AND (("kind" = 'CLAIM' AND "nextOwnerId" IS NOT NULL) OR ("kind" <> 'CLAIM' AND "nextOwnerId" IS NULL)));
COMMIT;
