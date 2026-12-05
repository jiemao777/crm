CREATE TYPE "CustomerSegmentKind" AS ENUM ('MANUAL', 'AI');

ALTER TABLE "customerSegment" ADD COLUMN "kind" "CustomerSegmentKind" NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "customerSegment" ADD COLUMN "note" TEXT;
