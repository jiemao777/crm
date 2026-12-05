ALTER TABLE "salesOrderStatusOption" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "salesOrderBlockedTransition" (
  "fromId" TEXT NOT NULL,
  "toId" TEXT NOT NULL,
  CONSTRAINT "salesOrderBlockedTransition_pkey" PRIMARY KEY ("fromId", "toId"),
  CONSTRAINT "salesOrderBlockedTransition_distinct" CHECK ("fromId" <> "toId"),
  CONSTRAINT "salesOrderBlockedTransition_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "salesOrderStatusOption" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "salesOrderBlockedTransition_toId_fkey" FOREIGN KEY ("toId") REFERENCES "salesOrderStatusOption" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "salesOrderBlockedTransition_toId_idx" ON "salesOrderBlockedTransition" ("toId");
