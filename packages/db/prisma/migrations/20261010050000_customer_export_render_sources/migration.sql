ALTER TABLE "customerExportJobItem"
    ADD COLUMN "renderedAttempt" INTEGER,
    ADD COLUMN "primaryContactId" TEXT;
ALTER TABLE "customerExportJobItem" ADD CONSTRAINT "customerExportJobItem_render_check" CHECK (
    ("renderedAttempt" IS NULL AND "primaryContactId" IS NULL)
    OR ("renderedAttempt" IS NOT NULL AND "renderedAttempt" > 0
        AND ("primaryContactId" IS NULL OR length(trim("primaryContactId")) > 0))
);
