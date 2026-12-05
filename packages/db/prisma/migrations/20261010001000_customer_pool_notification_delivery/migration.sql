ALTER TABLE "customerPoolNotification"
ADD COLUMN "sendLeaseId" UUID,
ADD COLUMN "sendLeaseUntil" TIMESTAMP(3),
ADD COLUMN "senderEmail" TEXT,
ADD COLUMN "recipientEmail" TEXT,
ADD COLUMN "companyName" TEXT,
ADD COLUMN "messageDate" TIMESTAMP(3);
CREATE INDEX "customerPoolNotification_sendLeaseUntil_idx" ON "customerPoolNotification"("sendLeaseUntil");
