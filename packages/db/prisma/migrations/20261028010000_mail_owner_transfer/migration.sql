CREATE TABLE "mailOwnerTransferConfig" (
  id text PRIMARY KEY DEFAULT 'workspace',
  enabled boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1
);
INSERT INTO "mailOwnerTransferConfig" (id) VALUES ('workspace');
CREATE TABLE "mailOwnerTransferGrant" (
  "copyId" text PRIMARY KEY,
  "receiptId" text NOT NULL UNIQUE,
  "companyId" text NOT NULL,
  "messageId" text NOT NULL,
  "recipientId" text NOT NULL,
  "sourceCopyId" text NOT NULL,
  origin text NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "mailOwnerTransferGrant_companyId_recipientId_idx" ON "mailOwnerTransferGrant" ("companyId", "recipientId");
CREATE TABLE "mailOwnerTransferJob" (
  id text PRIMARY KEY,
  "actorId" text NOT NULL,
  "requestId" uuid NOT NULL,
  "inputHash" text NOT NULL,
  input jsonb NOT NULL,
  source jsonb NOT NULL,
  retain boolean NOT NULL DEFAULT false,
  generation integer NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  reason text,
  before jsonb,
  after jsonb,
  "nextAttemptAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mailOwnerTransferJob_actorId_requestId_key" UNIQUE ("actorId", "requestId")
);
CREATE INDEX "mailOwnerTransferJob_status_nextAttemptAt_idx" ON "mailOwnerTransferJob" (status, "nextAttemptAt");

CREATE FUNCTION guard_owner_mail_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."ownerId" IS DISTINCT FROM NEW."ownerId" AND EXISTS (SELECT 1 FROM "mailOwnerTransferConfig" WHERE id='workspace' AND enabled) AND EXISTS (SELECT 1 FROM "emailThread" WHERE "companyId"=OLD.id) THEN
    IF NOT EXISTS (SELECT 1 FROM "mailOwnerTransferJob" j WHERE j.id=current_setting('crm.owner_transfer_job',true) AND j.status IN ('PENDING','DONE') AND EXISTS (SELECT 1 FROM jsonb_array_elements(j.input->'companies') c WHERE c->>'id'=OLD.id)) THEN
      RAISE EXCEPTION '客户包含邮件，请通过正式邮件交接入口变更负责人' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_owner_mail_transfer BEFORE UPDATE OF "ownerId" ON company FOR EACH ROW EXECUTE FUNCTION guard_owner_mail_transfer();
