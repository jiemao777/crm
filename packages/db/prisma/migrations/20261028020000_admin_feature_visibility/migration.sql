CREATE TABLE "adminFeatureVisibility" (
  "id" TEXT NOT NULL,
  "tradeVisible" BOOLEAN NOT NULL DEFAULT true,
  "duplicateVisible" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "adminFeatureVisibility_pkey" PRIMARY KEY ("id")
);
