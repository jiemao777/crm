BEGIN;

ALTER TABLE "partnerReviewPolicy" ALTER COLUMN "reviewerId" DROP NOT NULL;

DO $$
DECLARE
  policy_row RECORD;
  partner_kind TEXT;
  role_name TEXT;
  role_id TEXT;
  role_grants JSONB;
  previous_roles TEXT[];
  added_roles TEXT[];
  audit_actor CONSTANT TEXT := 'system:partner-review-role-migration';
BEGIN
  FOR policy_row IN
    SELECT id, "reviewerId" FROM "partnerReviewPolicy"
    WHERE id = 'workspace' AND "reviewerId" IS NOT NULL FOR UPDATE
  LOOP
    PERFORM id FROM "accessPolicy" WHERE id = policy_row.id FOR UPDATE;
    SELECT "roleIds" INTO previous_roles FROM "accessMember"
    WHERE "userId" = policy_row."reviewerId" FOR UPDATE;
    previous_roles := coalesce(previous_roles, ARRAY[]::TEXT[]);
    added_roles := ARRAY[]::TEXT[];

    FOREACH partner_kind IN ARRAY ARRAY['supplier','logistics'] LOOP
      role_id := gen_random_uuid()::TEXT;
      role_name := CASE partner_kind WHEN 'supplier' THEN '供应商档案审核' ELSE '物流商档案审核' END;
      IF EXISTS (SELECT 1 FROM "accessRole" WHERE name = role_name) THEN
        role_name := role_name || ' (' || role_id || ')';
      END IF;
      role_grants := jsonb_build_array(
        jsonb_build_object('resource', partner_kind, 'action', 'read', 'scope', 'all'),
        jsonb_build_object('resource', partner_kind, 'action', 'approve', 'scope', 'all')
      );
      INSERT INTO "accessRole" (id, name, grants, version, "updatedAt")
      VALUES (role_id, role_name, role_grants, 1, CURRENT_TIMESTAMP);
      INSERT INTO "accessAudit" (id, "actorId", action, "targetId", after)
      VALUES (gen_random_uuid()::TEXT, audit_actor, 'role.save', role_id,
              jsonb_build_object('name', role_name, 'grants', role_grants));
      added_roles := array_append(added_roles, role_id);
    END LOOP;

    INSERT INTO "accessMember" ("userId", "roleIds", version, "updatedAt")
    VALUES (policy_row."reviewerId", previous_roles || added_roles, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("userId") DO UPDATE SET "roleIds" = EXCLUDED."roleIds",
      version = "accessMember".version + 1, "updatedAt" = CURRENT_TIMESTAMP;
    INSERT INTO "accessAudit" (id, "actorId", action, "targetId", before, after)
    VALUES (gen_random_uuid()::TEXT, audit_actor, 'member.assign', policy_row."reviewerId",
            jsonb_build_object('roleIds', previous_roles),
            jsonb_build_object('roleIds', previous_roles || added_roles));
    UPDATE "agentTask" SET "finishedAt" = CURRENT_TIMESTAMP, outcome = 'Cancelled: permissions changed.'
    WHERE "userId" = policy_row."reviewerId" AND "finishedAt" IS NULL;
    UPDATE "accessPolicy" SET version = version + 1, "updatedAt" = CURRENT_TIMESTAMP WHERE id = policy_row.id;
    UPDATE "partnerReviewPolicy" SET "reviewerId" = NULL WHERE id = policy_row.id;
  END LOOP;
END $$;

COMMIT;
