BEGIN;
ALTER TABLE "company" ADD COLUMN "customerStarRating" INTEGER;
ALTER TABLE "company" ADD CONSTRAINT "company_customerStarRating_range" CHECK ("customerStarRating" IS NULL OR "customerStarRating" BETWEEN 1 AND 5);
COMMIT;
