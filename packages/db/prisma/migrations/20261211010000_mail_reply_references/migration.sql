-- Ancestor Message-IDs exactly as the sender wrote them, so a reply can
-- continue the recipient's conversation even when earlier mail is not stored.
ALTER TABLE "emailMessage" ADD COLUMN "replyReferences" TEXT;
