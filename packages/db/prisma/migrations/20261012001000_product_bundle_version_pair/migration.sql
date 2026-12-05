ALTER TABLE "productBundleItem" DROP CONSTRAINT "productBundleItem_versions_check";
ALTER TABLE "productBundleItem" ADD CONSTRAINT "productBundleItem_versions_check" CHECK ("productVersion" > 0 AND (("childVariantId" IS NULL AND "variantVersion" IS NULL) OR ("childVariantId" IS NOT NULL AND "variantVersion" IS NOT NULL AND "variantVersion" > 0)));
