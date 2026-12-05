CREATE TABLE "approverRestriction" (
    "approverId" TEXT NOT NULL,
    "submitterIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approverRestriction_pkey" PRIMARY KEY ("approverId")
);
