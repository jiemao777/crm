CREATE TABLE "partnerReviewPolicy" (
  id TEXT PRIMARY KEY REFERENCES organization(id) ON DELETE RESTRICT,
  "reviewerId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT
);

CREATE TABLE "partnerReview" (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('supplier', 'logistics')),
  operation TEXT NOT NULL,
  "recordKey" TEXT NOT NULL,
  label TEXT NOT NULL,
  "applicantId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  payload JSONB NOT NULL,
  changes JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  "reviewerId" TEXT REFERENCES "user"(id) ON DELETE RESTRICT,
  "resultId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  CHECK ((status = 'pending') = ("decidedAt" IS NULL)),
  CHECK ((status = 'pending') = ("reviewerId" IS NULL)),
  CHECK ("reviewerId" IS NULL OR "reviewerId" <> "applicantId")
);

CREATE UNIQUE INDEX "partnerReview_pending_key" ON "partnerReview"(kind, "recordKey") WHERE status = 'pending';
CREATE INDEX "partnerReview_kind_status_createdAt_idx" ON "partnerReview"(kind, status, "createdAt");
CREATE INDEX "partnerReview_applicantId_createdAt_idx" ON "partnerReview"("applicantId", "createdAt");
