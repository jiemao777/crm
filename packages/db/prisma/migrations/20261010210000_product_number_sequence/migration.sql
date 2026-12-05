CREATE TABLE "productNumberSequence" (
  "organizationId" TEXT NOT NULL,
  "lastValue" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "productNumberSequence_pkey" PRIMARY KEY ("organizationId"),
  CONSTRAINT "productNumberSequence_lastValue_check" CHECK ("lastValue" >= 0 AND "lastValue" <= 99999999),
  CONSTRAINT "productNumberSequence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
