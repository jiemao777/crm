BEGIN;

CREATE FUNCTION complete_website_inquiry_reply(
  inquiry_id TEXT, actor_id TEXT, sent_at TIMESTAMP(3), customer TEXT,
  external_reply BOOLEAN, attempt_id TEXT
) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "websiteInquiry" i
  SET status='REPLIED', "firstReplyAt"=sent_at, "ownerId"=actor_id,
    "assignerId"=CASE WHEN i.status='UNASSIGNED' THEN NULL ELSE i."assignerId" END,
    "customerEmail"=COALESCE(i."customerEmail",customer), version=i.version+1
  FROM "emailMessage" m
  WHERE i."messageId"=inquiry_id AND m.id=i."messageId" AND m."deletedAt" IS NULL
    AND customer IS NOT NULL AND lower(m."fromEmail")<>customer
    AND (lower(i."customerEmail")=customer OR (NOT external_reply AND i."customerEmail" IS NULL))
    AND (
      (i.status='ASSIGNED' AND i."ownerId"=actor_id)
      OR (external_reply AND i.status='UNASSIGNED' AND i."sourceOwnerId"=actor_id)
    )
    AND (NOT external_reply OR sent_at>i."receivedAt");
  IF NOT FOUND THEN RETURN FALSE; END IF;

  UPDATE "mailWork" w
  SET status='WAITING', "snoozedUntil"=NULL, "waitingAttemptId"=attempt_id,
    version=w.version+1, "updatedAt"=CURRENT_TIMESTAMP
  FROM "emailMessage" m
  WHERE m.id=inquiry_id AND w."threadId"=m."threadId"
    AND w."lastInboundId"=m.id AND w."ownerId"=actor_id AND w.status='NEEDS_REPLY';
  RETURN TRUE;
END $$;

CREATE OR REPLACE FUNCTION record_website_inquiry_reply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE customer TEXT := NEW.snapshot->>'websiteInquiryEmail';
BEGIN
  IF customer IS NOT NULL AND NEW.snapshot->>'originMessageId' IS NOT NULL AND
     (NEW.outcome='ACCEPTED' OR (NEW.outcome='PARTIAL' AND EXISTS(SELECT 1 FROM unnest(NEW.accepted) a WHERE lower(a)=customer))) THEN
    PERFORM complete_website_inquiry_reply(
      NEW.snapshot->>'originMessageId', NEW."userId", COALESCE(NEW."finishedAt",CURRENT_TIMESTAMP)::timestamp(3),
      customer, FALSE, CASE WHEN NEW.outcome='ACCEPTED' THEN NEW.id ELSE NULL END
    );
  END IF;
  RETURN NEW;
END $$;

COMMIT;
