CREATE TABLE "customerScheduleEditorPreference" (
  "userId" TEXT NOT NULL,
  "defaultFullEditor" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customerScheduleEditorPreference_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "customerScheduleEditorPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
