ALTER TABLE "mailAutoReplyPreference" ADD COLUMN "enabledAt" TIMESTAMP(3);
UPDATE "mailAutoReplyPreference" SET "enabledAt" = "updatedAt" WHERE "enabled" = true;
ALTER TABLE "mailAutoReplyPreference" ADD CONSTRAINT "mailAutoReplyPreference_enabled_at_valid" CHECK ("enabled" = ("enabledAt" IS NOT NULL));
