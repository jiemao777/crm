ALTER TABLE "customerSource" ADD COLUMN "parentId" TEXT;
ALTER TABLE "customerSource"
  ADD CONSTRAINT "customerSource_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "customerSource" ("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "customerSource_parentId_position_idx" ON "customerSource" ("parentId", "position");
