CREATE TABLE "activityContact" (
    "activityId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    CONSTRAINT "activityContact_pkey" PRIMARY KEY ("activityId", "contactId"),
    CONSTRAINT "activityContact_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activity"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "activityContact_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "activityContact_contactId_activityId_idx" ON "activityContact"("contactId", "activityId");
