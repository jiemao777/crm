CREATE TABLE "customerFollowRuleSettings" (
    "section" TEXT NOT NULL,
    "events" TEXT[] NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customerFollowRuleSettings_pkey" PRIMARY KEY ("section"),
    CONSTRAINT "customerFollowRuleSettings_section_check" CHECK ("section" IN ('CONTACT', 'FOLLOW_UP')),
    CONSTRAINT "customerFollowRuleSettings_version_check" CHECK ("version" > 0),
    CONSTRAINT "customerFollowRuleSettings_actor_check" CHECK (length(trim("updatedById")) > 0),
    CONSTRAINT "customerFollowRuleSettings_events_check" CHECK (
        array_position("events", NULL) IS NULL AND
        CASE "section"
            WHEN 'CONTACT' THEN "events" <@ ARRAY['refer_follow_company', 'refer_send_mail', 'refer_receive_mail', 'refer_edm', 'refer_modified_data', 'refer_remark', 'refer_modified_quotation', 'refer_modified_order', 'refer_upload_company_file', 'refer_contact_send_message', 'refer_contact_receive_message']::TEXT[]
            WHEN 'FOLLOW_UP' THEN "events" <@ ARRAY['refer_follow_contact_send_message', 'refer_follow_send_mail', 'refer_follow_edm', 'refer_follow_remark']::TEXT[]
            ELSE FALSE
        END
    )
);
