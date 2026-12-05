import { z } from "zod";

export const customerDuplicateSearchInput = z
	.object({
		field: z.enum([
			"ALL",
			"NAME",
			"NUMBER",
			"EMAIL",
			"EMAIL_SUFFIX",
			"CONTACT_NAME",
			"PHONE",
			"SOCIAL",
			"WEBSITE",
		]),
		query: z
			.string()
			.trim()
			.min(1)
			.max(300)
			.refine(
				(value) =>
					Array.from(value).every(
						(character) =>
							character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
					),
				"搜索内容包含无效字符",
			),
		page: z.number().int().min(0).max(50_000).default(0),
		pageSize: z.number().int().min(1).max(100).default(20),
	})
	.strict();
