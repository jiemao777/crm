CREATE TYPE "CustomerIntakeBlacklistKind" AS ENUM ('EMAIL', 'EMAIL_SUFFIX');

CREATE TABLE "customerIntakeBlacklist" (
    "id" TEXT NOT NULL,
    "kind" "CustomerIntakeBlacklistKind" NOT NULL,
    "value" VARCHAR(320) NOT NULL,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customerIntakeBlacklist_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customerIntakeBlacklist_kind_value_key" ON "customerIntakeBlacklist"("kind", "value");
CREATE INDEX "customerIntakeBlacklist_createdAt_id_idx" ON "customerIntakeBlacklist"("createdAt", "id");
