import { INQUIRY_STAGES } from "@crm/db/deal-stage";
import { paymentPlanInstallments } from "@crm/db/payment-plan-values";
import { z } from "zod";
import { listInput } from "../trpc/list-input";
import { orderFundAccountInput } from "./fund-accounts.contracts";
import {
	orderFeeCreateRows,
	orderFeeUpdateInput,
} from "./order-fees.contracts";

export const CLOSING_WINDOWS = [
	"overdue",
	"this-month",
	"next-month",
	"later",
	"none",
] as const;

export type ClosingWindow = (typeof CLOSING_WINDOWS)[number];

export const dealListInput = listInput.extend({
	status: z.string().default("all"),
	owner: z.string().default("all"),
	stage: z.string().default("all"),
	closing: z.string().default("all"),
	companyId: z.string().trim().min(1).max(100).optional(),
});

export type DealListInput = z.infer<typeof dealListInput>;

export const ORDER_STATUSES = [
	"DRAFT",
	"CONFIRMED",
	"IN_PRODUCTION",
	"READY_TO_SHIP",
	"SHIPPED",
	"DELIVERED",
	"COMPLETED",
	"CANCELLED",
] as const;

export const orderListInput = listInput.extend({
	source: z.enum(["current", "fumeng", "assigned"]).optional(),
	status: z.string().default("all"),
	owner: z.string().default("all"),
	merchandiser: z.string().trim().min(1).max(100).optional(),
	customerName: z.string().trim().max(200).default(""),
	customerShortName: z.string().trim().max(200).default(""),
	orderNumber: z.string().trim().max(100).default(""),
	orderName: z.string().trim().max(500).default(""),
	orderDate: z.string().trim().max(10).default(""),
});

export type OrderListInput = z.infer<typeof orderListInput>;

const stageEnum = z.enum(INQUIRY_STAGES);

const optionalText = z.string().trim().max(2_000).nullable().optional();

const tradeTermsInput = z.object({
	leadSource: z.string().trim().max(100).nullable().optional(),
	productSummary: optionalText,
	specification: optionalText,
	quantity: z.string().trim().max(100).nullable().optional(),
	unit: z.string().trim().max(30).nullable().optional(),
	targetPriceCents: z.number().int().min(0).nullable().optional(),
	incoterm: z
		.enum(["EXW", "FOB", "CFR", "CIF", "DAP", "DDP", "OTHER"])
		.nullable()
		.optional(),
	originPort: z.string().trim().max(120).nullable().optional(),
	destinationPort: z.string().trim().max(120).nullable().optional(),
	paymentTerms: z.string().trim().max(500).nullable().optional(),
	quoteValidUntil: z.string().nullable().optional(),
	requiredDeliveryDate: z.string().nullable().optional(),
});

export const dealCreateInput = z
	.object({
		name: z.string().trim().min(1, "An inquiry needs a name."),
		companyId: z.string().min(1, "An inquiry belongs to a customer."),
		ownerId: z.string().min(1, "An inquiry needs an owner."),
		stage: stageEnum.optional(),
		amountCents: z.number().int().min(0).nullable().optional(),
		currency: z.string().length(3).optional(),
		expectedOrderDate: z.string().nullable().optional(),
		expectedCloseDate: z.string().nullable().optional(),
		inquiryReceivedAt: z.string().nullable().optional(),
	})
	.extend(tradeTermsInput.shape);

export type DealCreateInput = z.infer<typeof dealCreateInput>;

const dealUpdateInput = z
	.object({
		name: z.string().trim().min(1).optional(),
		companyId: z.string().optional(),
		ownerId: z.string().optional(),
		amountCents: z.number().int().min(0).nullable().optional(),
		currency: z.string().length(3).optional(),
		expectedOrderDate: z.string().nullable().optional(),
		expectedCloseDate: z.string().nullable().optional(),
		inquiryReceivedAt: z.string().nullable().optional(),
		forecastContextManual: z.string().trim().max(4_000).nullable().optional(),
	})
	.extend(tradeTermsInput.shape);

export type DealUpdateInput = z.infer<typeof dealUpdateInput>;

export const dealUpdateArgs = z.object({
	id: z.string(),
	data: dealUpdateInput,
});

export const dealIdInput = z.object({ id: z.string() });

export const setStageInput = z.object({
	id: z.string(),
	stage: stageEnum,
	closedReason: z.string().trim().optional(),
});

export type SetStageInput = z.infer<typeof setStageInput>;

const quotationStatusEnum = z.enum([
	"DRAFT",
	"SENT",
	"ACCEPTED",
	"DECLINED",
	"EXPIRED",
]);

const decimalAmount = z
	.string()
	.trim()
	.regex(/^\d{1,12}(?:\.\d{1,6})?$/);
const decimalTotal = z
	.string()
	.trim()
	.regex(/^\d{1,14}(?:\.\d{1,4})?$/);
const catalogProduct = z.string().trim().min(1).max(100).nullable().optional();
const currencyCode = z
	.string()
	.trim()
	.regex(/^[A-Z]{3}$/i)
	.transform((value) => value.toUpperCase());
const calendarDate = z.iso.date().nullable().optional();
const lineQuantity = z
	.number()
	.positive()
	.lt(100_000_000_000_000)
	.refine(
		(value) => /^\d+(?:\.\d{1,4})?$/.test(String(value)),
		"数量最多保留四位小数",
	);

const deliveryFields = {
	deliveryTerms: optionalText,
	packingRequirements: optionalText,
};

const quotationItemInput = z
	.object({
		productName: z.string().trim().min(1, "A line needs a product name."),
		sku: z.string().trim().max(120).nullable().optional(),
		specification: z.string().trim().max(2_000).nullable().optional(),
		quantity: lineQuantity,
		productId: catalogProduct,
		unit: z.string().trim().max(30).nullable().optional(),
		unitPriceCents: z.number().int().min(0),
		unitPrice: decimalAmount.optional(),
		costAmount: decimalAmount.nullable().optional(),
		costCurrency: currencyCode.nullable().optional(),
		notes: optionalText,
	})
	.refine(({ costAmount, costCurrency }) => !!costAmount === !!costCurrency, {
		message: "请同时填写成本金额和币种",
		path: ["costCurrency"],
	});

const quotationTermsInput = z.object({
	...deliveryFields,
	customerReference: z.string().trim().max(200).nullable().optional(),
	quotationDate: calendarDate,
	paymentNetDays: z.number().int().min(0).max(9_999).nullable().optional(),
	currency: z.string().length(3).optional(),
	incoterm: z
		.enum(["EXW", "FOB", "CFR", "CIF", "DAP", "DDP", "OTHER"])
		.nullable()
		.optional(),
	originPort: z.string().trim().max(120).nullable().optional(),
	destinationPort: z.string().trim().max(120).nullable().optional(),
	paymentTerms: z.string().trim().max(500).nullable().optional(),
	leadTimeDays: z.number().int().min(0).max(9_999).nullable().optional(),
	validUntil: z.string().nullable().optional(),
	notes: z.string().trim().max(5_000).nullable().optional(),
});

export const quotationCreateInput = quotationTermsInput.extend({
	dealId: z.string(),
	items: z.array(quotationItemInput).min(1, "Add at least one line item."),
});

export type QuotationCreateInput = z.infer<typeof quotationCreateInput>;

export const quotationUpdateArgs = z.object({
	id: z.string(),
	data: quotationTermsInput.extend({
		items: z.array(quotationItemInput).min(1).optional(),
	}),
});

export type QuotationUpdateInput = z.infer<typeof quotationUpdateArgs>["data"];

export const quotationIdInput = z.object({ id: z.string() });
export const quotationToOrderInput = quotationIdInput.extend(
	orderFundAccountInput.shape,
);

export const setQuotationStatusInput = z.object({
	id: z.string(),
	status: quotationStatusEnum,
});

export const sampleStatusEnum = z.enum([
	"REQUESTED",
	"PREPARING",
	"SHIPPED",
	"DELIVERED",
	"APPROVED",
	"REJECTED",
]);

const sampleExtraFields = {
	sampleDate: calendarDate,
	freightPayer: z.enum(["COMPANY", "CUSTOMER", "SHARED"]).nullable().optional(),
	sampleCost: decimalTotal.nullable().optional(),
	currency: currencyCode.nullable().optional(),
	customerFeedback: optionalText,
	feedbackDate: calendarDate,
	items: z
		.array(
			z.object({
				productId: catalogProduct,
				productName: z.string().trim().min(1).max(500),
				specification: optionalText,
				unit: z.string().trim().max(30).nullable().optional(),
				quantity: lineQuantity,
				unitPrice: decimalAmount.nullable().optional(),
				notes: optionalText,
			}),
		)
		.max(100)
		.optional(),
};

export const sampleCreateInput = z.object({
	...sampleExtraFields,
	dealId: z.string(),
	product: z.string().trim().min(1),
	variant: z.string().trim().nullable().optional(),
	quantity: z.number().int().min(1).default(1),
	shipTo: z.string().trim().nullable().optional(),
	courier: z.string().trim().nullable().optional(),
	trackingNo: z.string().trim().nullable().optional(),
	notes: z.string().trim().nullable().optional(),
});

export const sampleUpdateArgs = z.object({
	id: z.string(),
	data: z.object({
		...sampleExtraFields,
		status: sampleStatusEnum.optional(),
		product: z.string().trim().optional(),
		variant: z.string().trim().nullable().optional(),
		quantity: z.number().int().min(1).optional(),
		shipTo: z.string().trim().nullable().optional(),
		courier: z.string().trim().nullable().optional(),
		trackingNo: z.string().trim().nullable().optional(),
		notes: z.string().trim().nullable().optional(),
	}),
});

export const sampleIdInput = z.object({ id: z.string() });

export const orderStatusEnum = z.enum([
	"DRAFT",
	"CONFIRMED",
	"IN_PRODUCTION",
	"READY_TO_SHIP",
	"SHIPPED",
	"DELIVERED",
	"COMPLETED",
	"CANCELLED",
]);

export const orderItemInput = z.object({
	productId: catalogProduct,
	sku: z.string().trim().nullable().optional(),
	description: z.string().trim().min(1),
	productName: z.string().trim().max(500).nullable().optional(),
	specification: optionalText,
	unit: z.string().trim().max(30).nullable().optional(),
	notes: optionalText,
	quantity: lineQuantity,
	unitPrice: z.number().nonnegative().lt(1_000_000_000_000),
	unitPriceDecimal: decimalAmount.optional(),
});

const tradeDeliveryFields = {
	...deliveryFields,
	portOfLoading: z.string().trim().max(120).nullable().optional(),
	portOfDischarge: z.string().trim().max(120).nullable().optional(),
	expectedCompletionDate: calendarDate,
	expectedDeliveryDate: calendarDate,
	estimatedCost: decimalTotal.nullable().optional(),
};

export const orderNameInput = z.string().trim().min(1).max(500);
export const orderNameUpdateInput = z
	.string()
	.trim()
	.max(500)
	.nullable()
	.transform((value) => (value === null || value === "" ? null : value));
export const customerAddressInput = z.string().trim().max(10000).nullable();
export const orderNoteInput = z.string().trim().max(2000).nullable();
export const orderStatusOptionIdInput = z.string().trim().min(1).max(100);
export const exchangeRateInput = z
	.number()
	.positive()
	.max(999_999_999)
	.nullable();

export const orderCollectionInput = z.union([
	z.object({ id: z.string() }),
	z.object({ companyId: z.string().min(1) }),
]);

export const orderCreateInput = z
	.object({
		...tradeDeliveryFields,
		...orderFundAccountInput.shape,
		dealId: z.string().trim().min(1).max(100).optional(),
		companyId: z.string().trim().min(1).max(100).optional(),
		currency: z.string().trim().default("USD"),
		statusOptionId: orderStatusOptionIdInput.optional(),
		exchangeRate: exchangeRateInput.optional(),
		incoterm: z.string().trim().nullable().optional(),
		paymentTerms: z.string().trim().nullable().optional(),
		notes: z.string().trim().nullable().optional(),
		orderName: orderNameInput.optional(),
		orderDate: z.string().trim().nullable().optional(),
		performanceOwnerId: z.string().trim().min(1).max(100).optional(),
		merchandiserId: z.string().trim().min(1).max(100).optional(),
		customerAddress: customerAddressInput.optional(),
		priceTermsNote: orderNoteInput.optional(),
		paymentMethodNote: orderNoteInput.optional(),
		paymentPlanId: z.string().trim().min(1).max(100).nullable().optional(),
		expectedPaymentPlanVersion: z.number().int().positive().optional(),
		fees: orderFeeCreateRows.optional(),
		items: z.array(orderItemInput).min(1, "Add at least one line item."),
	})
	.refine(({ companyId, dealId }) => companyId || dealId, {
		message: "请选择客户",
		path: ["companyId"],
	});

export const orderUpdateArgs = z.object({
	id: z.string(),
	data: z.object({
		...tradeDeliveryFields,
		...orderFundAccountInput.shape,
		status: orderStatusEnum.optional(),
		statusOptionId: orderStatusOptionIdInput.optional(),
		exchangeRate: exchangeRateInput.optional(),
		currency: z.string().trim().optional(),
		incoterm: z.string().trim().nullable().optional(),
		paymentTerms: z.string().trim().nullable().optional(),
		notes: z.string().trim().nullable().optional(),
		productionStart: z.string().nullable().optional(),
		productionEnd: z.string().nullable().optional(),
		shipDate: z.string().nullable().optional(),
		deliveryDate: z.string().nullable().optional(),
		orderName: orderNameUpdateInput.optional(),
		orderDate: z.string().trim().nullable().optional(),
		performanceOwnerId: z.string().trim().min(1).max(100).nullable().optional(),
		merchandiserId: z.string().trim().min(1).max(100).nullable().optional(),
		customerAddress: customerAddressInput.optional(),
		priceTermsNote: orderNoteInput.optional(),
		paymentMethodNote: orderNoteInput.optional(),
		paymentPlanId: z.string().trim().min(1).max(100).nullable().optional(),
		expectedPaymentPlanVersion: z.number().int().positive().optional(),
		fees: orderFeeUpdateInput.optional(),
		items: z.array(orderItemInput).min(1).max(500).optional(),
	}),
});

export const paymentPlanTemplateInput = z.object({
	id: z.string().optional(),
	name: z.string().trim().min(1).max(100),
	installments: paymentPlanInstallments,
	version: z.number().int().nonnegative(),
});

export const orderIdInput = z.object({ id: z.string() });
export const orderDocumentsInput = orderIdInput.extend({
	shipmentId: z.string().min(1).max(100).optional(),
});

export const submitSalesOrderInput = orderIdInput.extend({
	approverId: z.string().trim().min(1).max(100),
	fallbackApproverId: z.string().trim().min(1).max(100).nullable().optional(),
	comment: optionalText,
});

export const reviewSalesOrderInput = orderIdInput
	.extend({
		round: z.number().int().positive(),
		decision: z.enum(["APPROVED", "REJECTED"]),
		comment: optionalText,
	})
	.refine(({ decision, comment }) => decision !== "REJECTED" || !!comment, {
		message: "请填写驳回原因",
		path: ["comment"],
	});

export const salesMilestoneInput = orderIdInput.extend({
	milestoneId: z.string().trim().min(1).max(100).optional(),
	name: z.string().trim().min(1).max(120),
	ownerId: z.string().trim().min(1).max(100).nullable().optional(),
	plannedDate: calendarDate,
	actualDate: calendarDate,
	dueDate: calendarDate,
	note: optionalText,
	status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
});

export const paymentKindEnum = z.enum(["DEPOSIT", "BALANCE", "INSTALLMENT"]);

export const paymentCreateInput = z.object({
	orderId: z.string(),
	kind: paymentKindEnum.default("INSTALLMENT"),
	amountCents: z.number().int().positive("An amount greater than zero."),
	expectedAt: z.string().nullable().optional(),
	receivedAt: z.string().nullable().optional(),
	reference: z.string().trim().max(200).nullable().optional(),
	notes: z.string().trim().max(2_000).nullable().optional(),
});

export const paymentUpdateArgs = z.object({
	id: z.string(),
	data: z.object({
		kind: paymentKindEnum.optional(),
		amountCents: z.number().int().positive().optional(),
		expectedAt: z.string().nullable().optional(),
		receivedAt: z.string().nullable().optional(),
		reference: z.string().trim().max(200).nullable().optional(),
		notes: z.string().trim().max(2_000).nullable().optional(),
	}),
});

export const paymentIdInput = z.object({ id: z.string() });

export type SampleCreateInput = z.infer<typeof sampleCreateInput>;
export type SampleUpdateInput = z.infer<typeof sampleUpdateArgs>["data"];
export type OrderCreateInput = z.infer<typeof orderCreateInput>;
export type OrderUpdateInput = z.infer<typeof orderUpdateArgs>["data"];
export type PaymentPlanTemplateInput = z.infer<typeof paymentPlanTemplateInput>;
export type PaymentCreateInput = z.infer<typeof paymentCreateInput>;
export type PaymentUpdateInput = z.infer<typeof paymentUpdateArgs>["data"];
