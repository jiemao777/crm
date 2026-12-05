CREATE TABLE "mailboxShare" (
    "ownerId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mailboxShare_pkey" PRIMARY KEY ("ownerId", "recipientId"),
    CONSTRAINT "mailboxShare_distinct_users" CHECK ("ownerId" <> "recipientId")
);

CREATE INDEX "mailboxShare_recipientId_idx" ON "mailboxShare"("recipientId");

ALTER TABLE "mailboxShare" ADD CONSTRAINT "mailboxShare_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mailboxShare" ADD CONSTRAINT "mailboxShare_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "emailMessageSync" ("id", "messageId", "userId", "source", "createdAt")
SELECT 'mail-ownership-' || m."id", m."id", m."syncedByUserId", 'legacy-ownership', CURRENT_TIMESTAMP
FROM "emailMessage" m
JOIN "user" u ON u."id" = m."syncedByUserId"
WHERE NOT EXISTS (
    SELECT 1 FROM "emailMessageSync" s WHERE s."messageId" = m."id" AND s."userId" = m."syncedByUserId"
)
ON CONFLICT DO NOTHING;
