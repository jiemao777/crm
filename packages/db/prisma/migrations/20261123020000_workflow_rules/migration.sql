CREATE TABLE "workflowRules" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "purchaseApprovalThresholdCny" DECIMAL(18,2),
    "numberPrefixes" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "workflowRules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workflowRules_positive_threshold" CHECK ("purchaseApprovalThresholdCny" > 0),
    CONSTRAINT "workflowRules_prefixes_object" CHECK (jsonb_typeof("numberPrefixes") = 'object')
);

CREATE TABLE "workflowNumberPrefix" (
    "prefix" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    CONSTRAINT "workflowNumberPrefix_pkey" PRIMARY KEY ("prefix"),
    CONSTRAINT "workflowNumberPrefix_format" CHECK ("prefix" ~ '^[A-Z][A-Z0-9]{0,11}$'),
    CONSTRAINT "workflowNumberPrefix_kind" CHECK ("kind" IN ('PO','SHIP','CI','PL','CONTRACT','PR','RCPT'))
);

INSERT INTO "workflowRules" ("id", "updatedAt") VALUES ('workspace', CURRENT_TIMESTAMP);
INSERT INTO "workflowNumberPrefix" ("prefix", "kind") VALUES
    ('PO','PO'), ('SHIP','SHIP'), ('CI','CI'), ('PL','PL'),
    ('CONTRACT','CONTRACT'), ('PR','PR'), ('RCPT','RCPT');
