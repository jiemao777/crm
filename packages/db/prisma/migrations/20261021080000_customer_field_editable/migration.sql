ALTER TABLE "customerFieldDefinition" ADD COLUMN "editable" BOOLEAN NOT NULL DEFAULT true;

UPDATE "customerFieldDefinition"
SET "name" = '录入日期', "normalizedName" = '录入日期', "required" = true, "editable" = true, "updatedAt" = now()
WHERE "name" = '小满·录入日期';

UPDATE "customerFieldDefinition"
SET "name" = '产品范围', "normalizedName" = '产品范围', "required" = true, "editable" = true, "updatedAt" = now()
WHERE "name" = '小满·产品范围';

UPDATE "customerFieldDefinition"
SET "name" = '创建人', "normalizedName" = '创建人', "editable" = true, "updatedAt" = now()
WHERE "name" = '小满·创建人（自定义）';

UPDATE "customerFieldDefinition"
SET "editable" = false, "updatedAt" = now()
WHERE ("name" LIKE '小满·%' OR "name" LIKE '迁移·%')
  AND "name" NOT IN ('录入日期', '产品范围', '创建人');
