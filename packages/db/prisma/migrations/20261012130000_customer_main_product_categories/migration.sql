ALTER TABLE "company" ADD COLUMN "mainProductCategoryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
