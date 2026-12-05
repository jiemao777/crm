CREATE TABLE "productSpecificationGroup" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "productSpecificationGroup_name_check" CHECK (length("name") BETWEEN 1 AND 200 AND "name" = btrim("name") AND "normalizedName" = lower("name")),
  CONSTRAINT "productSpecificationGroup_version_check" CHECK ("version" > 0),
  CONSTRAINT "productSpecificationGroup_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "productSpecificationGroup_id_organizationId_key" UNIQUE ("id", "organizationId"),
  CONSTRAINT "productSpecificationGroup_organizationId_normalizedName_key" UNIQUE ("organizationId", "normalizedName")
);
CREATE TABLE "productSpecification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "groupId" TEXT,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "productSpecification_name_check" CHECK (length("name") BETWEEN 1 AND 200 AND "name" = btrim("name") AND "normalizedName" = lower("name")),
  CONSTRAINT "productSpecification_version_check" CHECK ("version" > 0),
  CONSTRAINT "productSpecification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "productSpecification_groupId_organizationId_fkey" FOREIGN KEY ("groupId", "organizationId") REFERENCES "productSpecificationGroup"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "productSpecification_organizationId_normalizedName_key" UNIQUE ("organizationId", "normalizedName")
);
CREATE INDEX "productSpecification_organizationId_groupId_createdAt_id_idx" ON "productSpecification"("organizationId", "groupId", "createdAt", "id");
CREATE TABLE "productSpecificationValue" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "specificationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  CONSTRAINT "productSpecificationValue_name_check" CHECK (length("name") BETWEEN 1 AND 200 AND "name" = btrim("name") AND "normalizedName" = lower("name")),
  CONSTRAINT "productSpecificationValue_position_check" CHECK ("position" >= 0 AND "position" < 200),
  CONSTRAINT "productSpecificationValue_specificationId_fkey" FOREIGN KEY ("specificationId") REFERENCES "productSpecification"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "productSpecificationValue_specificationId_normalizedName_key" UNIQUE ("specificationId", "normalizedName"),
  CONSTRAINT "productSpecificationValue_specificationId_position_key" UNIQUE ("specificationId", "position")
);
