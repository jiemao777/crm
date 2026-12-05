CREATE TYPE "CustomerFollowTaskExecutorMode" AS ENUM ('ROLE', 'MEMBER');
ALTER TABLE "customerFollowTaskRule"
    ADD COLUMN "executorMode" "CustomerFollowTaskExecutorMode" NOT NULL DEFAULT 'ROLE',
    ADD COLUMN "memberIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ALTER COLUMN "roleIds" SET DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "customerFollowTaskRule" DROP CONSTRAINT "customerFollowTaskRule_values_check";
ALTER TABLE "customerFollowTaskRule" ADD CONSTRAINT "customerFollowTaskRule_values_check" CHECK (
    length(trim("name")) > 0 AND "version" > 0 AND "days" > 0 AND "reminderDays" >= 0
    AND array_position("roleIds", NULL) IS NULL
    AND array_position("memberIds", NULL) IS NULL
    AND length(trim("createdById")) > 0 AND length(trim("configuredById")) > 0
    AND jsonb_typeof("target") = 'object'
    AND (
        ("executorMode" = 'ROLE' AND cardinality("roleIds") > 0 AND cardinality("memberIds") = 0)
        OR ("executorMode" = 'MEMBER' AND cardinality("memberIds") > 0 AND cardinality("roleIds") = 0)
    )
);
