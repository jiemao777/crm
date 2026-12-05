CREATE TABLE "customerListPreference" (
    "userId" TEXT NOT NULL,
    "view" TEXT NOT NULL,
    "hiddenColumns" TEXT[],
    "sort" TEXT,
    "dir" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customerListPreference_pkey" PRIMARY KEY ("userId","view")
);

ALTER TABLE "customerListPreference" ADD CONSTRAINT "customerListPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
