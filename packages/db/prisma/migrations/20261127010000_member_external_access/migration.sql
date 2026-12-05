ALTER TABLE "member" ADD COLUMN "externalAccessAllowed" BOOLEAN NOT NULL DEFAULT false;

CREATE VIEW "externalAccessMember" AS
SELECT u.id, lower(u.email) AS email
FROM "member" m JOIN "user" u ON u.id = m."userId"
WHERE m."organizationId" = 'workspace' AND m."externalAccessAllowed"
  AND u."emailVerified" AND u."disabledAt" IS NULL;
