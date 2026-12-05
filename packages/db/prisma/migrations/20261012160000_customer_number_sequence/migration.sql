CREATE TABLE "customerNumberSequence" (
    "id" TEXT NOT NULL,
    "value" DECIMAL(101,0) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerNumberSequence_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerNumberSequence_value_check" CHECK ("value" >= 0)
);
