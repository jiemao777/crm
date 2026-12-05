import { mailResearchFields } from "@crm/db/mail-research";
import { z } from "zod";
export const mailCustomerSourceInput = z
	.object({ threadId: z.string().min(1).max(100) })
	.strict();
export const mailCustomerPickerInput = mailCustomerSourceInput.extend({
	kind: z.enum(["company", "contact"]),
	q: z.string().trim().max(200).default(""),
	ownerIds: z.array(z.string().min(1).max(100)).max(100).default([]),
	groupId: z.string().max(100).default(""),
	page: z.number().int().min(1).max(10000).default(1),
	recent: z.boolean().default(false),
});
export const mailCustomerLinkInput = mailCustomerSourceInput.extend({
	kind: z.enum(["company", "contact"]),
	targetId: z.string().min(1).max(100),
	name: z.string().trim().min(1).max(200),
	email: z.email().max(320),
});
export const mailResearchSaveInput = mailCustomerSourceInput.extend({
	fields: mailResearchFields,
	version: z.number().int().min(0),
	requestId: z.uuid(),
});
export const mailResearchHistoryInput = mailCustomerSourceInput.extend({
	cursor: z.number().int().positive().nullish(),
	direction: z.literal("forward").optional(),
});
