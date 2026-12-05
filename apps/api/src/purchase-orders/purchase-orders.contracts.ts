import { z } from "zod";
import { listInput } from "../trpc/list-input";

export const purchaseOrderStatuses = [
	"DRAFT",
	"PENDING_APPROVAL",
	"APPROVED",
	"REJECTED",
	"ORDERED",
	"IN_TRANSIT",
	"DELIVERED",
	"COMPLETED",
	"CANCELLED",
	"HISTORICAL",
] as const;

export const purchaseOrderTransitions = [
	"approve",
	"reject",
	"reopen",
	"place",
	"dispatch",
	"deliver",
	"complete",
	"cancel",
] as const;

const text = (size: number) => z.string().trim().max(size).nullish();
const query = z.string().trim().max(200);
const id = z.string().trim().min(1).max(200);
const version = z.number().int().positive().max(2_147_483_646);
const currency = z
	.string()
	.trim()
	.toUpperCase()
	.regex(/^[A-Z]{3}$/);
const decimal = (precision: number, scale: number) =>
	z
		.string()
		.trim()
		.regex(new RegExp(`^\\d{1,${precision - scale}}(?:\\.\\d{1,${scale}})?$`));
const positive = (value: string) => /[1-9]/.test(value);
const rate = decimal(18, 8).refine(positive);
const date = z.iso.date().refine((value) => Number(value.slice(0, 4)) >= 1900);

const purchaseItem = z
	.object({
		productName: z.string().trim().min(1).max(500),
		specification: text(500),
		supplierSku: text(120),
		hsCode: text(32),
		unit: text(80),
		notes: text(2000),
		quantity: decimal(18, 4).refine(positive),
		unitPrice: decimal(18, 6),
		currency,
		exchangeRate: rate.nullish(),
		salesOrderItemId: id.nullish(),
		productId: id.nullish(),
		supplierProductId: id.nullish(),
	})
	.strict();

export const purchaseOrderDetailInput = z.object({ id }).strict();
export const purchaseOrderListInput = listInput.extend({
	q: query.default(""),
	page: z.number().int().min(1).max(100000).default(1),
	source: z.enum(["current", "fumeng", "all"]).default("current"),
	status: z.enum(purchaseOrderStatuses).optional(),
});
export const purchaseOrderOptionsInput = z
	.object({
		q: query.optional(),
		supplierQuery: query.optional(),
		salesQuery: query.optional(),
		productQuery: query.optional(),
		approverQuery: query.optional(),
		supplierId: id.optional(),
	})
	.strict();
export const purchaseOrderSaveInput = z
	.object({
		id: id.optional(),
		version: version.optional(),
		supplierId: id,
		orderDate: date,
		supplierOrderNumber: text(120),
		expectedDeliveryDate: date.nullish(),
		paymentTerms: text(500),
		paymentNetDays: z.number().int().min(0).max(3650).nullish(),
		incoterm: text(20),
		notes: text(4000),
		currency,
		exchangeRate: rate.nullish(),
		shippingCost: decimal(18, 4).default("0"),
		taxRate: decimal(9, 4)
			.refine((value) => Number(value) <= 100)
			.default("0"),
		items: z.array(purchaseItem).min(1).max(200),
	})
	.strict()
	.superRefine((value, context) => {
		if (!!value.id !== (value.version !== undefined))
			context.addIssue({
				code: "custom",
				path: ["version"],
				message: "修改采购单需提供当前版本",
			});
		if (
			value.expectedDeliveryDate &&
			value.expectedDeliveryDate < value.orderDate
		)
			context.addIssue({
				code: "custom",
				path: ["expectedDeliveryDate"],
				message: "预计交货日期不能早于采购日期",
			});
	});
export const purchaseOrderSubmitInput = z
	.object({
		id,
		version,
		approverId: id.optional(),
		backupApproverId: id.nullish(),
		workflowVersion: version.optional(),
	})
	.strict();
export const purchaseOrderTransitionInput = z
	.object({
		id,
		version,
		action: z.enum(purchaseOrderTransitions),
		note: text(2000),
		actualDeliveryDate: date.nullish(),
		etd: date.nullish(),
		eta: date.nullish(),
		trackingNo: text(120),
		carrier: text(120),
	})
	.strict();

export type PurchaseOrderStatus = (typeof purchaseOrderStatuses)[number];
export type PurchaseTransition = (typeof purchaseOrderTransitions)[number];
export type PurchaseAction = PurchaseTransition | "submit" | "edit" | "export";
export type PurchaseOrderSaveInput = z.infer<typeof purchaseOrderSaveInput>;
export type PurchaseOrderItemInput = PurchaseOrderSaveInput["items"][number];
