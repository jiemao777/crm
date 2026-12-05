BEGIN;

CREATE TABLE "customerPoolRule" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(500) NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "target" JSONB NOT NULL,
    "condition" VARCHAR(32) NOT NULL,
    "days" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,
    "configuredById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerPoolRule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerPoolRule_valid" CHECK (
        length(btrim("name")) > 0 AND
        length(btrim("createdById")) > 0 AND
        length(btrim("configuredById")) > 0 AND
        "version" > 0 AND "days" > 0 AND
        "condition" = 'NO_CONTACT' AND
        jsonb_typeof("target") = 'object'
    )
);

CREATE INDEX "customerPoolRule_enabled_startsAt_id_idx" ON "customerPoolRule"("enabled", "startsAt", "id");

COMMIT;
