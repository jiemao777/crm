ALTER TABLE "productVariant"
ADD COLUMN "notes" TEXT NOT NULL DEFAULT '',
ADD COLUMN "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN "costPrice" DECIMAL(18,6),
ADD COLUMN "costCurrency" VARCHAR(3),
ADD CONSTRAINT "productVariant_cost_pair_check" CHECK (("costPrice" IS NULL AND "costCurrency" IS NULL) OR ("costPrice" IS NOT NULL AND "costPrice" >= 0 AND "costCurrency" IS NOT NULL AND "costCurrency" ~ '^[A-Z]{3}$')),
ADD CONSTRAINT "productVariant_notes_length_check" CHECK (length("notes") <= 20000),
ADD CONSTRAINT "productVariant_description_length_check" CHECK (length("description") <= 20000);
