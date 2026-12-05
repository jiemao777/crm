CREATE TYPE "SystemFeedbackStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

CREATE TABLE "systemFeedback" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "pagePath" TEXT,
    "status" "SystemFeedbackStatus" NOT NULL DEFAULT 'OPEN',
    "authorId" TEXT NOT NULL,
    "adminReply" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "ownerReadAt" TIMESTAMP(3),
    "authorReadAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "ownerNotifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "systemFeedback_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "systemFeedbackAttachment" (
    "id" TEXT NOT NULL,
    "feedbackId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "systemFeedbackAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "systemFeedback_authorId_createdAt_idx" ON "systemFeedback"("authorId", "createdAt" DESC);
CREATE INDEX "systemFeedback_status_createdAt_idx" ON "systemFeedback"("status", "createdAt" DESC);
CREATE INDEX "systemFeedback_ownerReadAt_ownerNotifiedAt_idx" ON "systemFeedback"("ownerReadAt", "ownerNotifiedAt");
CREATE INDEX "systemFeedback_authorId_authorReadAt_authorNotifiedAt_idx" ON "systemFeedback"("authorId", "authorReadAt", "authorNotifiedAt");
CREATE INDEX "systemFeedbackAttachment_feedbackId_createdAt_idx" ON "systemFeedbackAttachment"("feedbackId", "createdAt");

ALTER TABLE "systemFeedback" ADD CONSTRAINT "systemFeedback_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "systemFeedback" ADD CONSTRAINT "systemFeedback_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "systemFeedbackAttachment" ADD CONSTRAINT "systemFeedbackAttachment_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "systemFeedback"("id") ON DELETE CASCADE ON UPDATE CASCADE;
