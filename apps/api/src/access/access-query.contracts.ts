import { z } from "zod";

const id = z.string().trim().min(1).max(160);
const query = z.string().trim().max(200).default("");
const object = z.enum(["company", "contact", "order", "mail"]);

export const accessQueryMembersInput = z.object({ q: query });
export const accessQueryRecordsInput = z.object({ object, q: query });
export const accessQueryInput = z.object({ object, userId: id, recordId: id });

export const accessQueryOptions = z.array(
	z.object({
		id: z.string(),
		label: z.string(),
		detail: z.string().optional(),
	}),
);

const decision = z.object({
	allowed: z.boolean(),
	reason: z.enum([
		"administrator",
		"owner",
		"follower",
		"managed_department_tree",
		"role_scope",
		"public_pool",
		"record_shared",
		"mailbox_grant",
		"mailbox_owner",
		"policy_disabled",
		"account_disabled",
		"role_denied",
		"scope_denied",
		"recycled",
		"recycle_qualification",
		"unsupported",
		"not_primary_contact",
		"mail_download_denied",
	]),
});

export const accessQueryOutput = z.object({
	read: decision,
	update: decision,
	delete: decision,
	export: decision,
});

export type AccessQueryDecision = z.infer<typeof decision>;
export type AccessQueryResult = z.infer<typeof accessQueryOutput>;
export type AccessQueryInput = z.infer<typeof accessQueryInput>;
