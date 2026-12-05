CREATE TABLE "customerMatchingSettings" (
    "section" TEXT NOT NULL,
    "values" TEXT[] NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerMatchingSettings_pkey" PRIMARY KEY ("section"),
    CONSTRAINT "customerMatchingSettings_section_check" CHECK ("section" IN ('COUNTRY', 'CUSTOMER_TYPE', 'PRODUCT', 'COMPANY_SIZE')),
    CONSTRAINT "customerMatchingSettings_version_check" CHECK ("version" > 0),
    CONSTRAINT "customerMatchingSettings_actor_check" CHECK (length("updatedById") BETWEEN 1 AND 100 AND "updatedById" = btrim("updatedById") AND "updatedById" !~ '[[:cntrl:]]'),
    CONSTRAINT "customerMatchingSettings_values_check" CHECK (cardinality("values") <= 20000 AND array_position("values", NULL) IS NULL AND array_position("values", '') IS NULL AND COALESCE(array_ndims("values"), 1) = 1)
);
