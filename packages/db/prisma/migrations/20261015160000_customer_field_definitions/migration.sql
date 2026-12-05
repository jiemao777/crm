CREATE TYPE "CustomerFieldType" AS ENUM ('TEXT', 'NUMBER', 'DATE');

CREATE TABLE "customerFieldDefinition" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "type" "CustomerFieldType" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerFieldDefinition_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customerFieldDefinition_normalizedName_key" ON "customerFieldDefinition"("normalizedName");
CREATE INDEX "customerFieldDefinition_visible_position_idx" ON "customerFieldDefinition"("visible", "position");

ALTER TABLE "company" ADD COLUMN "customFields" JSONB;
ALTER TABLE "contact" ADD COLUMN "customFields" JSONB;
