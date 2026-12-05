BEGIN;

CREATE TABLE "customerSegment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerSegment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customerSegment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "customerSegment_userId_normalizedName_key" ON "customerSegment"("userId", "normalizedName");
CREATE INDEX "customerSegment_userId_createdAt_idx" ON "customerSegment"("userId", "createdAt");

COMMIT;
