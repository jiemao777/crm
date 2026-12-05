BEGIN;

CREATE TABLE "websiteInquiry" (
  "messageId" TEXT PRIMARY KEY REFERENCES "emailMessage"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "sourceAccountId" TEXT, "sourceOwnerId" TEXT NOT NULL, template TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL, "customerEmail" TEXT, "customerName" TEXT, "companyName" TEXT,
  country TEXT, phone TEXT, request TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'UNASSIGNED'
  CHECK (status IN ('UNASSIGNED','ASSIGNED','REPLIED','INVALID')), "ownerId" TEXT, "assignerId" TEXT,
  "assignedAt" TIMESTAMP(3), "firstReplyAt" TIMESTAMP(3), note TEXT NOT NULL DEFAULT '',
  "receiptId" TEXT, "copyId" TEXT, version INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "websiteInquiry_status_receivedAt_idx" ON "websiteInquiry"(status,"receivedAt");
CREATE INDEX "websiteInquiry_ownerId_status_idx" ON "websiteInquiry"("ownerId",status);
CREATE TABLE "websiteInquirySettings" (
  "captureFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  id TEXT PRIMARY KEY, mailbox TEXT NOT NULL, "contactSender" TEXT NOT NULL, "contactPrefix" TEXT NOT NULL,
  "inquirySender" TEXT NOT NULL, "inquiryPrefix" TEXT NOT NULL, "overdueHours" INTEGER NOT NULL DEFAULT 24
);
INSERT INTO "websiteInquirySettings" (id,mailbox,"contactSender","contactPrefix","inquirySender","inquiryPrefix")
SELECT id,'peter@pangoogroup.com','chensong77777@gmail.com','Inquiry "','info@pangoogroup.com','[Inquiry]'
FROM organization WHERE id='workspace' AND slug='pangoo';
INSERT INTO "accessRole"(id,name,grants,"updatedAt")
VALUES ('access-inquiry-operations','运营管理员','[{"resource":"website_inquiry","action":"read","scope":"all"},{"resource":"website_inquiry","action":"assign","scope":"all"},{"resource":"website_inquiry","action":"manage","scope":"all"}]',CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

CREATE FUNCTION record_website_inquiry_reply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE customer TEXT := NEW.snapshot->>'websiteInquiryEmail';
BEGIN
  IF customer IS NOT NULL AND NEW.snapshot->>'originMessageId' IS NOT NULL AND
     (NEW.outcome='ACCEPTED' OR (NEW.outcome='PARTIAL' AND EXISTS(SELECT 1 FROM unnest(NEW.accepted) a WHERE lower(a)=customer))) THEN
    UPDATE "websiteInquiry" SET status='REPLIED', "firstReplyAt"=COALESCE(NEW."finishedAt",CURRENT_TIMESTAMP),
      "customerEmail"=COALESCE("customerEmail",customer), version=version+1
    WHERE "messageId"=NEW.snapshot->>'originMessageId' AND "ownerId"=NEW."userId" AND status='ASSIGNED'
      AND customer IS NOT NULL AND ("customerEmail" IS NULL OR lower("customerEmail")=customer);
    IF FOUND THEN
      UPDATE "mailWork" w
        SET status='WAITING', "snoozedUntil"=NULL,
          "waitingAttemptId"=CASE WHEN NEW.outcome='ACCEPTED' THEN NEW.id ELSE NULL END,
          version=w.version+1, "updatedAt"=CURRENT_TIMESTAMP
        FROM "emailMessage" m
        WHERE m.id=NEW.snapshot->>'originMessageId' AND w."threadId"=m."threadId"
          AND w."lastInboundId"=m.id AND w."ownerId"=NEW."userId" AND w.status='NEEDS_REPLY';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER website_inquiry_reply AFTER UPDATE OF outcome ON "emailSendAttempt"
FOR EACH ROW WHEN (NEW.outcome IN ('ACCEPTED','PARTIAL')) EXECUTE FUNCTION record_website_inquiry_reply();
ALTER TABLE "websiteInquiry" ADD COLUMN "linkedCompanyId" TEXT REFERENCES company(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "websiteInquiry_customerEmail_idx" ON "websiteInquiry" ("customerEmail");
CREATE FUNCTION link_new_website_inquiry_customer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE inquiry_email TEXT := lower(trim(NEW.email));
DECLARE company_id TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "websiteInquiry" WHERE "customerEmail"=inquiry_email AND "linkedCompanyId" IS NULL) THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='company' THEN company_id:=NEW.id; ELSE company_id:=NEW."companyId"; END IF;
  IF company_id IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM company c WHERE c.id<>company_id AND NOT EXISTS(SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId"=c.id)
    AND (lower(c.email)=inquiry_email OR EXISTS(SELECT 1 FROM contact p WHERE p."companyId"=c.id AND lower(p.email)=inquiry_email))
  ) THEN
    UPDATE "websiteInquiry" SET "linkedCompanyId"=company_id WHERE "customerEmail"=inquiry_email AND "linkedCompanyId" IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER website_inquiry_customer_created AFTER INSERT OR UPDATE OF email ON company
FOR EACH ROW WHEN (NEW.email IS NOT NULL) EXECUTE FUNCTION link_new_website_inquiry_customer();
CREATE TRIGGER website_inquiry_contact_created AFTER INSERT OR UPDATE OF email,"companyId" ON contact
FOR EACH ROW WHEN (NEW.email IS NOT NULL AND NEW."companyId" IS NOT NULL) EXECUTE FUNCTION link_new_website_inquiry_customer();

COMMIT;
