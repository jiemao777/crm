BEGIN;

CREATE TABLE "productCategoryCatalog" (
  "organizationId" TEXT PRIMARY KEY REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "nodes" JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof("nodes") = 'array' AND jsonb_array_length("nodes") <= 100000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

COMMIT;
