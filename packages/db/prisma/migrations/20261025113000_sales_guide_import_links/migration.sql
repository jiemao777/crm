ALTER TABLE "salesGuideItem" ADD COLUMN "links" JSONB NOT NULL DEFAULT '[]';
UPDATE "salesGuideItem" SET "links" = jsonb_build_array(jsonb_build_object('stage', "stage", 'step', "step")) WHERE "step" <> '';
CREATE TABLE "salesGuideImport" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "requestId" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "total" INTEGER NOT NULL,
  "succeeded" INTEGER NOT NULL,
  "failed" INTEGER NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "salesGuideImport_userId_requestId_key" ON "salesGuideImport"("userId", "requestId");
CREATE INDEX "salesGuideImport_userId_createdAt_idx" ON "salesGuideImport"("userId", "createdAt");
