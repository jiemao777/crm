import { z } from "zod";
import { orderFundAccountInput } from "../deals/fund-accounts.contracts";
import { orderSampleChoicesInput } from "../deals/order-sample-choices";

const text = z.string().trim().max(2000).nullable();
export const quotationKey = z.object({ id: z.string().min(1) });
export const convertCustomerQuotationInput = quotationKey.extend({
	expectedRowVersion: z.number().int().positive(),
	confirmedCustomerAcceptance: z.literal(true),
	...orderFundAccountInput.shape,
	...orderSampleChoicesInput.shape,
});
export type ConvertCustomerQuotationInput = z.infer<
	typeof convertCustomerQuotationInput
>;
const search = z.object({
	companyId: z.string().min(1).optional(),
	q: z.string().trim().max(200).default(""),
});
export const quotationLookup = search.extend({
	limit: z.number().int().min(1).max(100).default(30),
});
export const quotationList = search.extend({
	page: z.number().int().min(1).max(1000000).default(1),
	pageSize: z.number().int().min(1).max(100).default(30),
	sourceType: z.enum(["CRM", "EXCEL", "WORD", "EMAIL_TEXT"]).optional(),
	status: z.enum(["EXPIRED", "RATE_CHANGED", "OK"]).optional(),
	dateFrom: z.iso.date().optional(),
	dateTo: z.iso.date().optional(),
});
const quantity = z
	.string()
	.regex(/^\d{1,14}(?:\.\d{1,4})?$/)
	.refine((v) => Number(v) > 0);
const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/);
export const revisionInput = z.object({
	parentQuotationId: z.string().min(1),
	expectedRowVersion: z.number().int().positive(),
	currency: z.string().regex(/^[A-Z]{3}$/),
	exchangeRate: z
		.string()
		.regex(/^\d{1,10}(?:\.\d{1,4})?$/)
		.refine((v) => Number(v) > 0)
		.nullable(),
	incoterm: z
		.enum(["EXW", "FOB", "CFR", "CIF", "DAP", "DDP", "OTHER"])
		.nullable(),
	originPort: text,
	destinationPort: text,
	validUntil: z.iso.date().nullable(),
	items: z
		.array(
			z.object({
				id: z.string().min(1).optional(),
				productName: z.string().trim().min(1).max(500),
				sku: text,
				specification: text,
				unit: text,
				quantity,
				unitPrice: amount,
			}),
		)
		.min(1)
		.max(1000),
});
export type RevisionInput = z.infer<typeof revisionInput>;

export const quotationLocation = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("excel"),
		sheetName: z.string(),
		rowIndex: z.number().int(),
		cells: z.record(z.string(), z.string()).optional(),
	}),
	z.object({
		kind: z.literal("word"),
		tableIndex: z.number().int(),
		rowIndex: z.number().int(),
		cells: z.record(z.string(), z.number().int()).optional(),
	}),
	z.object({
		kind: z.literal("email"),
		excerpt: z.string(),
		messageId: z.string().optional(),
	}),
]);
const change = z.object({
	field: z.string(),
	before: z.string().nullable(),
	after: z.string().nullable(),
	percent: z.string().nullable(),
});
export const revisionDiff = z.object({
	header: z.array(change),
	items: z.array(
		z.object({
			id: z.string().nullable(),
			sortOrder: z.number().optional(),
			action: z.enum(["add", "delete", "update"]),
			changes: z.array(change).optional(),
			before: z.record(z.string(), z.string().nullable()).optional(),
		}),
	),
});
