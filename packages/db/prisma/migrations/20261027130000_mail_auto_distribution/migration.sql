CREATE TABLE "mailAutoDistributionConfig" (
 "id" TEXT NOT NULL,
 "enabled" BOOLEAN NOT NULL DEFAULT false,
 "actorId" TEXT,
 "sourceAccountId" TEXT,
 "generation" INTEGER NOT NULL DEFAULT 0,
 "activatedAt" TIMESTAMP(3),
 CONSTRAINT "mailAutoDistributionConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mailAutoDistributionEvent" (
 "id" TEXT NOT NULL,
 "generation" INTEGER NOT NULL,
 "actorId" TEXT NOT NULL,
 "sourceAccountId" TEXT NOT NULL,
 "sourceCopyId" TEXT NOT NULL,
 "threadId" TEXT NOT NULL,
 "messageId" TEXT NOT NULL,
 "companyId" TEXT,
 "recipientId" TEXT,
 "status" TEXT NOT NULL,
 "reason" TEXT,
 "attempts" INTEGER NOT NULL DEFAULT 0,
 "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 "completedAt" TIMESTAMP(3),
 "receiptId" TEXT,
 "copyId" TEXT,
 "auditId" TEXT,
 CONSTRAINT "mailAutoDistributionEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mailAutoDistributionEvent_generation_sourceCopyId_key" ON "mailAutoDistributionEvent"("generation", "sourceCopyId");
CREATE INDEX "mailAutoDistributionEvent_status_createdAt_idx" ON "mailAutoDistributionEvent"("status", "createdAt");

CREATE FUNCTION "queueMailAutoDistributionCopy"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cfg "mailAutoDistributionConfig"%ROWTYPE; tid TEXT; cid TEXT; ownerid TEXT;
BEGIN
 SELECT * INTO cfg FROM "mailAutoDistributionConfig" WHERE id='workspace' FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled OR cfg."actorId" IS NULL OR cfg."sourceAccountId" IS NULL OR NEW."userId"<>cfg."actorId" OR NEW."mailboxAccountId" IS DISTINCT FROM cfg."sourceAccountId" OR NEW.source='crm-distribution' OR NEW."providerDeletedAt" IS NOT NULL THEN RETURN NEW; END IF;
 SELECT t.id,t."companyId" INTO tid,cid FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" WHERE m.id=NEW."messageId" FOR SHARE OF t;
 IF tid IS NULL THEN RETURN NEW; END IF;
 IF cid IS NOT NULL THEN SELECT "ownerId" INTO ownerid FROM company WHERE id=cid; END IF;
 INSERT INTO "mailAutoDistributionEvent" (id,generation,"actorId","sourceAccountId","sourceCopyId","threadId","messageId","companyId","recipientId",status,"updatedAt") VALUES (cfg.generation::text || ':' || NEW.id,cfg.generation,cfg."actorId",cfg."sourceAccountId",NEW.id,tid,NEW."messageId",cid,ownerid,CASE WHEN cid IS NULL THEN 'WAITING' ELSE 'PENDING' END,CURRENT_TIMESTAMP) ON CONFLICT (generation,"sourceCopyId") DO NOTHING;
 RETURN NEW;
END $$;

CREATE FUNCTION "queueMailAutoDistributionLink"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cfg "mailAutoDistributionConfig"%ROWTYPE; ownerid TEXT;
BEGIN
 IF OLD."companyId" IS NOT NULL OR NEW."companyId" IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO cfg FROM "mailAutoDistributionConfig" WHERE id='workspace' FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled THEN RETURN NEW; END IF;
 SELECT "ownerId" INTO ownerid FROM company WHERE id=NEW."companyId";
 UPDATE "mailAutoDistributionEvent" SET "companyId"=NEW."companyId", "recipientId"=ownerid,status='PENDING',"updatedAt"=CURRENT_TIMESTAMP WHERE "threadId"=NEW.id AND generation=cfg.generation AND status='WAITING';
 RETURN NEW;
END $$;
CREATE TRIGGER "mail_auto_distribution_copy" AFTER INSERT ON "emailMessageSync" FOR EACH ROW EXECUTE FUNCTION "queueMailAutoDistributionCopy"();
CREATE TRIGGER "mail_auto_distribution_link" AFTER UPDATE OF "companyId" ON "emailThread" FOR EACH ROW EXECUTE FUNCTION "queueMailAutoDistributionLink"();
