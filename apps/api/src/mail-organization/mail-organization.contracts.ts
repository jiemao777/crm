import { z } from "zod";

export const mailConditionSchema = z.object({
	field: z.enum(["from", "to", "subject", "body", "attachment", "direction"]),
	operator: z.enum(["contains", "exact"]),
	value: z.string().trim().min(1).max(500),
});
export const mailConditionsSchema = z.array(mailConditionSchema).min(1).max(20);
export const mailActionSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("folder"), folderId: z.string().min(1) }),
	z.object({ type: z.literal("label"), labelId: z.string().min(1) }),
	z.object({
		type: z.enum([
			"read",
			"unread",
			"star",
			"unstar",
			"archive",
			"trash",
			"mute",
		]),
	}),
]);
export const mailActionsSchema = z.array(mailActionSchema).min(1).max(20);
const editable = {
	id: z.string().min(1).optional(),
	version: z.number().int().nonnegative().default(0),
};
export const saveMailFolderInput = z.object({
	...editable,
	name: z.string().trim().min(1).max(100),
	parentId: z.string().min(1).nullable().default(null),
	mailboxAccountId: z.string().min(1).nullable().default(null),
});
export const saveMailLabelInput = z.object({
	...editable,
	name: z.string().trim().min(1).max(100),
	color: z
		.enum(["blue", "green", "violet", "orange", "rose", "graphite"])
		.default("blue"),
});
export const saveMailRuleInput = z.object({
	...editable,
	name: z.string().trim().min(1).max(100),
	direction: z.enum(["INCOMING", "OUTGOING"]),
	enabled: z.boolean().default(true),
	priority: z.number().int().min(0).max(10000).default(100),
	match: z.enum(["ALL", "ANY"]).default("ALL"),
	conditions: mailConditionsSchema,
	actions: mailActionsSchema,
	stopProcessing: z.boolean().default(false),
	mailboxAccountId: z.string().min(1).nullable().default(null),
});
export const saveMailBlacklistInput = z.object({
	...editable,
	kind: z.enum(["ADDRESS", "DOMAIN"]),
	value: z.string().trim().min(1).max(320),
	mailboxAccountId: z.string().min(1).nullable().default(null),
});
export const deleteMailOrganizationInput = z.object({
	kind: z.enum(["folder", "label", "rule", "blacklist"]),
	id: z.string().min(1),
	version: z.number().int().nonnegative(),
});
export const organizeMailInput = z.object({
	messageIds: z.array(z.string().min(1)).min(1).max(50000),
	folderId: z.string().min(1).nullable().optional(),
	addLabelIds: z.array(z.string().min(1)).max(20).default([]),
	removeLabelIds: z.array(z.string().min(1)).max(20).default([]),
});
export const organizationSearchInput = z.object({
	folderId: z.string().min(1).optional(),
	includeSubfolders: z.boolean().default(true),
	labelIds: z.array(z.string().min(1)).max(20).default([]),
	labelMatch: z.enum(["ALL", "ANY"]).default("ALL"),
	mailboxAccountId: z.string().min(1).optional(),
	match: z.enum(["ALL", "ANY"]).default("ALL"),
	conditions: z.array(mailConditionSchema).max(20).default([]),
	state: z.enum(["active", "trash"]).default("active"),
	limit: z.number().int().min(1).max(100).default(50),
	cursor: z
		.object({ sentAt: z.iso.datetime(), id: z.string().min(1) })
		.optional(),
});
export const reportMailSpamInput = z
	.object({
		messageIds: z.array(z.string().min(1)).min(1).max(100),
		blockSender: z.boolean().default(true),
	})
	.strict();
export type MailCondition = z.infer<typeof mailConditionSchema>;
export type MailAction = z.infer<typeof mailActionSchema>;
export type OrganizationSearch = z.infer<typeof organizationSearchInput>;
