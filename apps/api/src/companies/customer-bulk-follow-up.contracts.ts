import { readMailDocument } from "@crm/db/mail-content";
import { z } from "zod";

export const customerBulkFollowUpInput = z
	.object({
		requestId: z.uuid(),
		companyIds: z
			.array(z.string().trim().min(1).max(100))
			.min(1)
			.max(200)
			.refine((ids) => new Set(ids).size === ids.length, "客户不能重复选择"),
		body: z.string().trim().min(1).max(5000),
		document: z
			.unknown()
			.transform((value, ctx) => {
				try {
					return readMailDocument(value);
				} catch {
					ctx.addIssue({ code: "custom", message: "跟进内容格式无效" });
					return z.NEVER;
				}
			})
			.optional(),
		attachments: z
			.array(
				z
					.object({
						companyId: z.string().min(1).max(100),
						documentId: z.string().min(1).max(100),
						assetId: z.string().min(1).max(100).optional(),
						inline: z.boolean().default(false),
					})
					.strict(),
			)
			.max(1000)
			.refine(
				(values) =>
					new Set(
						values.map((value) => `${value.companyId}:${value.documentId}`),
					).size === values.length,
				"附件不能重复选择",
			)
			.default([]),
		mentionedUserIds: z
			.array(z.string().min(1).max(100))
			.max(50)
			.refine((ids) => new Set(ids).size === ids.length)
			.default([]),
		contacts: z
			.array(
				z
					.object({
						companyId: z.string().trim().min(1).max(100),
						contactId: z.string().trim().min(1).max(100),
					})
					.strict(),
			)
			.max(200)
			.refine(
				(values) =>
					new Set(values.map((value) => value.companyId)).size ===
					values.length,
				"每个客户只能选择一个联系人",
			)
			.default([]),
		nextFollowUp: z
			.object({
				date: z.iso.date(),
				startsAt: z.iso.datetime({ offset: true }).optional(),
				endsAt: z.iso.datetime({ offset: true }).optional(),
				timezone: z
					.string()
					.min(1)
					.max(100)
					.refine((value) => {
						try {
							new Intl.DateTimeFormat("en", { timeZone: value });
							return true;
						} catch {
							return false;
						}
					}, "Invalid timezone"),
			})
			.strict()
			.refine(
				(value) =>
					(!value.startsAt && !value.endsAt) ||
					(!!value.startsAt &&
						!!value.endsAt &&
						Date.parse(value.endsAt) > Date.parse(value.startsAt)),
				"跟进时间范围无效",
			)
			.nullable()
			.default(null),
	})
	.strict();

export const customerFollowUpMentionReadInput = z
	.object({ id: z.string().min(1).max(100) })
	.strict();
export const customerFollowUpSnippetsInput = z
	.object({ snippets: z.array(z.string().trim().min(1).max(5000)).max(50) })
	.strict();
