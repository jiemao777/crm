ALTER TABLE "orderExchangeRate"
    ADD COLUMN "source" TEXT NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN "sourcePublishedAt" TIMESTAMP(3),
    ADD CONSTRAINT "orderExchangeRate_source_check" CHECK (
        ("source" = 'MANUAL' AND "sourcePublishedAt" IS NULL)
        OR ("source" = 'BOC_SPOT_BUY' AND "sourcePublishedAt" IS NOT NULL)
    );

ALTER TABLE "orderExchangeRateRule"
    ADD COLUMN "autoSyncEnabled" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "appreciationThresholdPercent" DECIMAL(6, 2) NOT NULL DEFAULT 1,
    ADD CONSTRAINT "orderExchangeRateRule_appreciation_threshold_check"
        CHECK ("appreciationThresholdPercent" BETWEEN 0.01 AND 99.99);
