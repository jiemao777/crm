ALTER TABLE "company" ADD COLUMN "additionalLeadSources" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "contact" ADD COLUMN "seniority" TEXT, ADD COLUMN "birthday" DATE;

CREATE INDEX "company_additionalLeadSources_idx" ON "company" USING GIN ("additionalLeadSources");

INSERT INTO "customerFieldDefinition"
    ("id", "name", "normalizedName", "type", "required", "position", "createdById", "updatedAt")
SELECT id, name, name, 'TEXT'::"CustomerFieldType", true, position, 'system', CURRENT_TIMESTAMP
FROM (
    VALUES
        ('customer-entry-date', '录入日期', 0, ARRAY['录入日期', '录入时间', '小满·录入日期', '小满·录入时间']),
        ('customer-product-range', '产品范围', 1, ARRAY['产品范围', '小满·产品范围'])
) AS defaults(id, name, position, aliases)
WHERE NOT EXISTS (
    SELECT 1 FROM "customerFieldDefinition" AS field WHERE field."normalizedName" = ANY(defaults.aliases)
)
ON CONFLICT DO NOTHING;
