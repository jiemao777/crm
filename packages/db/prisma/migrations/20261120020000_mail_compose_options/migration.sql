ALTER TABLE "emailDraft"
  ADD COLUMN "urgent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "markPending" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "privateNote" VARCHAR(4000);

ALTER TABLE "mailPersonalState" ADD COLUMN "privateNote" VARCHAR(4000);
