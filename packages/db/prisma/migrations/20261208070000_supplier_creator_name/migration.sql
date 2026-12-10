-- The confirmed Chinese name of the active recorder, kept alongside the
-- system account so imported suppliers still show the name staff recognise.
ALTER TABLE "supplier" ADD COLUMN "createdByName" TEXT;
