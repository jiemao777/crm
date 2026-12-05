CREATE TABLE "mailResearchRun" (
 "id" TEXT NOT NULL PRIMARY KEY, "sourceId" TEXT NOT NULL, "version" INTEGER NOT NULL, "requestId" TEXT NOT NULL,
 "fields" JSONB NOT NULL, "status" TEXT NOT NULL DEFAULT 'running', "result" JSONB, "error" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "completedAt" TIMESTAMP(3),
 CONSTRAINT "mailResearchRun_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "mailResearchSource"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mailResearchRun_sourceId_version_key" ON "mailResearchRun"("sourceId", "version");
CREATE UNIQUE INDEX "mailResearchRun_sourceId_requestId_key" ON "mailResearchRun"("sourceId", "requestId");
INSERT INTO "mailResearchRun" ("id", "sourceId", "version", "requestId", "fields", "status", "result", "error", "createdAt", "completedAt")
SELECT 'legacy_' || "id", "id", "version", "requestId",
 jsonb_build_object('companyName', "companyName", 'country', "country", 'phoneCode', "phoneCode", 'phone', "phone", 'contactEmail', "contactEmail", 'website', "website"),
 "status", "result", "error", "updatedAt", CASE WHEN "status" = 'running' THEN NULL ELSE "updatedAt" END
FROM "mailResearchSource";
