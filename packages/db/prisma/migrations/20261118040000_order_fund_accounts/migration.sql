CREATE TABLE "fundAccount" (
  "id" TEXT NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "normalizedName" VARCHAR(200) NOT NULL,
  "holder" VARCHAR(300) NOT NULL,
  "bank" VARCHAR(300) NOT NULL,
  "number" VARCHAR(200) NOT NULL,
  "address" VARCHAR(2000),
  "moreInformation" VARCHAR(10000),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "fundAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fundAccount_normalizedName_key" ON "fundAccount" ("normalizedName");

CREATE TABLE "orderFundAccount" (
  "orderId" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "sourceVersion" INTEGER NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "holder" VARCHAR(300) NOT NULL,
  "bank" VARCHAR(300) NOT NULL,
  "number" VARCHAR(200) NOT NULL,
  "address" VARCHAR(2000),
  "moreInformation" VARCHAR(10000),
  CONSTRAINT "orderFundAccount_pkey" PRIMARY KEY ("orderId"),
  CONSTRAINT "orderFundAccount_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "salesOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
