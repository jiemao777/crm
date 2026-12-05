CREATE TABLE "mailCopyDeletion" (
    "userId" TEXT NOT NULL,
    "rfcMessageId" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mailCopyDeletion_pkey" PRIMARY KEY ("userId","rfcMessageId")
);
