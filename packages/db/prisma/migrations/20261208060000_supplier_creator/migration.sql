-- Supplier recorder: the active system account that entered the supplier, plus
-- the name of a historical recorder who has left and therefore has no account.
ALTER TABLE "supplier" ADD COLUMN "createdById" TEXT;
ALTER TABLE "supplier" ADD COLUMN "legacyCreatorName" TEXT;

CREATE INDEX "supplier_createdById_idx" ON "supplier"("createdById");

ALTER TABLE "supplier"
  ADD CONSTRAINT "supplier_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
