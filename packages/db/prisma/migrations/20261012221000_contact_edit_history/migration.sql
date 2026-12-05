ALTER TYPE "CustomerHistoryKind" ADD VALUE 'CONTACT_EDIT';

BEGIN;
ALTER TABLE "customerHistoryEvent" DROP CONSTRAINT "customerHistoryEvent_contact_kind_check";
ALTER TABLE "customerHistoryEvent" ADD CONSTRAINT "customerHistoryEvent_contact_kind_check"
CHECK (("kind" = 'COMPANY_EDIT' AND "contactId" IS NULL) OR ("kind" IN ('CONTACT_CREATE', 'CONTACT_EDIT') AND "contactId" IS NOT NULL));
COMMIT;
