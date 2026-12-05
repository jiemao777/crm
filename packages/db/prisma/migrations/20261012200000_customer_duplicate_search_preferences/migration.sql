CREATE TABLE "customerDuplicateSearchPreference" (
 "userId" TEXT NOT NULL,
 "columnOrder" TEXT[] NOT NULL,
 "visibleColumns" TEXT[] NOT NULL,
 "version" INTEGER NOT NULL DEFAULT 1,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "customerDuplicateSearchPreference_pkey" PRIMARY KEY ("userId"),
 CONSTRAINT "customerDuplicateSearchPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
