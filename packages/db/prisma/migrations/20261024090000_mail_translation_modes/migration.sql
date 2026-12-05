ALTER TABLE "appSetting"
ADD COLUMN "mailTranslationMode" TEXT NOT NULL DEFAULT 'browser',
ADD COLUMN "mailMachineTranslationUrl" TEXT,
ADD COLUMN "encryptedMailMachineTranslationKey" TEXT,
ADD COLUMN "mailMachineTranslationKeyHint" TEXT;
