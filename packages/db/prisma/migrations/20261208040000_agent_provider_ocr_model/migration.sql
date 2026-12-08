ALTER TABLE "agentModelProvider" ADD COLUMN "ocrModelId" TEXT;
ALTER TABLE "appSetting" ADD COLUMN "useLegacyOcrProvider" BOOLEAN NOT NULL DEFAULT true;
UPDATE "appSetting" SET "useLegacyOcrProvider" = false WHERE "agentProviderId" IS NOT NULL;
