import { quotationMailTerm } from "@crm/db/quotation-extraction";
import { z } from "zod";
import { revisionInput } from "./quotations.contracts";

export const columnFields = [
	"sku",
	"productName",
	"specification",
	"quantity",
	"unit",
	"unitPrice",
	"lineTotal",
] as const;
export type ColumnField = (typeof columnFields)[number];
export const excelMapping = z.object({
	sheetName: z.string().min(1).max(100),
	headerRow: z.number().int().min(1).max(10000),
	columns: z.partialRecord(
		z.enum(columnFields),
		z.string().regex(/^[A-Z]{1,3}$/),
	),
});
export type Mapping = z.infer<typeof excelMapping>;
export const stagedExcel = z.object({
	uploadToken: z.uuid(),
	companyId: z.string().min(1).max(200),
});
export const mapExcelInput = stagedExcel.extend({ mapping: excelMapping });
export const confirmExcelInput = stagedExcel.extend({
	mapping: excelMapping.optional(),
	originalQuoteNumber: z.string().trim().max(200).nullable(),
	quotationDate: z.iso.date().nullable(),
	currency: revisionInput.shape.currency,
	incoterm: revisionInput.shape.incoterm,
	exchangeRate: revisionInput.shape.exchangeRate,
	items: z
		.array(
			revisionInput.shape.items.element.omit({ id: true }).extend({
				sheetName: z.string(),
				rowIndex: z.number().int().positive(),
			}),
		)
		.min(1)
		.max(1000),
});
export type ExcelItem = z.infer<typeof confirmExcelInput>["items"][number];
export const mailQuoteSource = z.object({
	companyId: z.string().min(1).max(200),
	messageId: z.string().min(1).max(200),
	scope: z.enum(["message", "thread"]).optional(),
});
export const mailQuoteAttachment = mailQuoteSource
	.omit({ scope: true })
	.extend({
		attachmentId: z.string().min(1).max(200),
	});
export const confirmMailQuote = mailQuoteSource.extend({
	...confirmExcelInput.pick({
		originalQuoteNumber: true,
		quotationDate: true,
		currency: true,
		incoterm: true,
		exchangeRate: true,
	}).shape,
	validUntil: z.iso.date().nullable(),
	terms: z.array(quotationMailTerm).max(80).optional(),
	items: z
		.array(
			revisionInput.shape.items.element
				.omit({ id: true })
				.extend({ excerpt: z.string().trim().min(1).max(2000) }),
		)
		.min(1)
		.max(200),
});
export const suggestColumnsInput = stagedExcel.extend({
	sheetName: z.string().min(1).max(100),
});
export const excelBytesLimit = 20 * 1024 * 1024;
