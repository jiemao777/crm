ALTER TABLE "logisticsCompany" ADD COLUMN "createdById" TEXT
  REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "logisticsCompany_createdById_idx" ON "logisticsCompany"("createdById");
