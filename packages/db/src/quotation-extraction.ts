import { z } from "zod";
export const quotationTableFields = z.enum([
	"sku",
	"productName",
	"specification",
	"quantity",
	"unit",
	"unitPrice",
	"lineTotal",
]);
export const quotationMappingSuggestion = z.object({
	headerRow: z.number().int().min(1).max(10000),
	columns: z
		.array(
			z.object({
				field: quotationTableFields,
				column: z.string().regex(/^[A-Z]{1,3}$/),
			}),
		)
		.max(7),
});
const short = z.string().max(2000).nullable();
export const quotationEmailDraft = z.object({
	originalQuoteNumber: short,
	quotationDate: z.iso.date().nullable(),
	validUntil: z.iso.date().nullable(),
	currency: z
		.string()
		.regex(/^[A-Z]{3}$/)
		.nullable(),
	incoterm: z
		.enum(["FOB", "CIF", "EXW", "CFR", "DDP", "DAP", "OTHER"])
		.nullable(),
	exchangeRate: z
		.string()
		.regex(/^\d{1,10}(?:\.\d{1,4})?$/)
		.nullable(),
	items: z
		.array(
			z.object({
				productName: z.string().min(1).max(500),
				sku: short,
				specification: short,
				unit: short,
				quantity: z
					.string()
					.regex(/^\d{1,14}(?:\.\d{1,4})?$/)
					.nullable(),
				unitPrice: z
					.string()
					.regex(/^\d{1,12}(?:\.\d{1,6})?$/)
					.nullable(),
				excerpt: z.string().min(1).max(2000),
			}),
		)
		.max(200),
});
export const quotationMailTerm = z.object({
	kind: z.enum(["fee", "total", "future", "other"]),
	description: z.string().min(1).max(500),
	excerpt: z.string().min(1).max(2000),
});
export const quotationThreadDraft = quotationEmailDraft.extend({
	terms: z.array(quotationMailTerm).max(80),
});
export const quotationExtractionRequest = z.object({
	mode: z.enum(["email_body", "email_thread", "table_mapping"]),
	text: z.string().min(1).max(96000),
	usageUserId: z.string().min(1).max(200),
});
