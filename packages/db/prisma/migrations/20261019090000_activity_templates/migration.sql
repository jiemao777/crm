CREATE TABLE "activityTemplate" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "kind" "ActivityType",
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activityTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "activityTemplate_name_idx" ON "activityTemplate"("name");