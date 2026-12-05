CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "emailMessage_subject_idx" ON "emailMessage" USING GIN ("subject" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "emailMessage_fromEmail_idx" ON "emailMessage" USING GIN ("fromEmail" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "emailMessage_fromName_idx" ON "emailMessage" USING GIN ("fromName" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "emailMessage_body_idx" ON "emailMessage" USING GIN ("body" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "emailAttachment_filename_idx" ON "emailAttachment" USING GIN ("filename" gin_trgm_ops);
