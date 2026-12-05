CREATE TABLE "accessRoleFieldPolicy" (
 "roleId" TEXT NOT NULL PRIMARY KEY,
 "rules" JSONB NOT NULL,
 "version" INTEGER NOT NULL DEFAULT 1,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "accessRoleFieldPolicy_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "accessRole"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
