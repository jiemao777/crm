CREATE TABLE "salesGuideItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" "MailTemplateScope" NOT NULL DEFAULT 'PERSONAL',
    "kind" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "filename" TEXT,
    "size" INTEGER,
    "content" BYTEA,
    "version" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "salesGuideItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "salesGuideItem_scope_userId_stage_step_kind_idx" ON "salesGuideItem"("scope", "userId", "stage", "step", "kind");
ALTER TABLE "salesGuideItem" ADD CONSTRAINT "salesGuideItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
