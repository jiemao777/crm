import { z } from "zod";

export const mailResearchFields = z
	.object({
		companyName: z.string().trim().max(200),
		country: z.string().trim().max(100),
		phoneCode: z.string().trim().max(16),
		phone: z.string().trim().max(80),
		contactEmail: z.union([z.literal(""), z.email().max(320)]),
		website: z
			.string()
			.trim()
			.max(2000)
			.refine((value) => {
				if (!value) return true;
				try {
					const url = new URL(
						value.includes("://") ? value : `https://${value}`,
					);
					return (
						["https:", "http:"].includes(url.protocol) &&
						!url.username &&
						!url.password &&
						url.hostname.includes(".")
					);
				} catch {
					return false;
				}
			}, "请输入有效的公司官网"),
	})
	.strict()
	.refine(
		(value) =>
			Boolean(value.companyName || value.contactEmail || value.website),
		"公司名称、联系人邮箱、公司官网至少填写一个",
	);
export const mailResearchProfile = z.object({
	companyName: z.string().max(1000),
	country: z.string().max(1000),
	website: z.string().max(2000),
	contactName: z.string().max(1000),
	contactEmail: z.string().max(1000),
	phone: z.string().max(1000),
	position: z.string().max(1000),
	contactSocials: z
		.array(z.object({ title: z.string(), url: z.url() }))
		.max(10),
	companySocials: z
		.array(z.object({ title: z.string(), url: z.url() }))
		.max(10),
	employees: z.string().max(2000),
	annualSales: z.string().max(2000),
	trade: z.string().max(4000),
	imports: z.string().max(4000),
	exports: z.string().max(4000),
	exhibitions: z.string().max(4000),
	keyContacts: z.string().max(4000),
	contactEvidence: z.string().max(8000),
	companyEvidence: z.string().max(8000),
	tags: z.array(z.string().max(100)).max(6),
});
export const mailResearchReport = z.object({
	summary: z.string().max(12000),
	products: z.string().max(8000),
	market: z.string().max(8000),
	evidence: z.string().max(8000),
	profile: mailResearchProfile.optional(),
});
export const mailResearchGenerationReport = mailResearchReport.extend({
	profile: mailResearchProfile,
});
export const mailResearchResult = z.object({
	report: mailResearchReport,
	sources: z
		.array(z.object({ title: z.string().max(1000), url: z.url().max(2000) }))
		.max(20),
	provider: z.string().max(100),
});
