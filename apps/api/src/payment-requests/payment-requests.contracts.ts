import { z } from "zod";
import { listInput } from "../trpc/list-input";

export const paymentRequestStatuses = [
	"DRAFT",
	"PENDING_APPROVAL",
	"APPROVED",
	"REJECTED",
	"PAID",
	"CANCELLED",
	"HISTORICAL",
] as const;
export const paymentRequestKinds = [
	"PREPAYMENT",
	"INVOICE",
	"BALANCE",
	"OTHER",
] as const;
export const paymentRequestTransitions = [
	"approve",
	"reject",
	"reopen",
	"cancel",
] as const;

const text = (size: number) => z.string().trim().max(size).nullish();
const query = z.string().trim().max(200);
const id = z.string().trim().min(1).max(200);
const version = z.number().int().positive().max(2_147_483_646);
export const currency = z
	.string()
	.trim()
	.toUpperCase()
	.regex(/^[A-Z]{3}$/);
export const decimal = (precision: number, scale: number) =>
	z
		.string()
		.trim()
		.regex(new RegExp(`^\\d{1,${precision - scale}}(?:\\.\\d{1,${scale}})?$`));
export const positive = (value: string) => /[1-9]/.test(value);
export const date = z.iso
	.date()
	.refine((value) => Number(value.slice(0, 4)) >= 1900);

export const paymentRequestListInput = listInput.extend({
	source: z.enum(["current", "fumeng", "all"]).default("current"),
	status: z.enum(paymentRequestStatuses).optional(),
	kind: z.enum(paymentRequestKinds).optional(),
});

export const paymentRequestDetailInput = z.object({ id });

export const paymentRequestOptionsInput = z.object({
	q: query.optional(),
	supplierQuery: query.optional(),
	purchaseQuery: query.optional(),
	salesQuery: query.optional(),
	approverQuery: query.optional(),
	payeeQuery: query.optional(),
	contractNumbers: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});

export const paymentRequestDocumentInput = z.object({ id, documentId: id });

export const paymentRequestSaveInput = z
	.object({
		id: id.optional(),
		version: version.optional(),
		kind: z.enum(paymentRequestKinds),
		supplierId: id.nullish(),
		purchaseOrderId: id.nullish(),
		purchaseAmount: decimal(18, 4)
			.refine(positive, "采购单抵扣金额须大于 0")
			.nullish(),
		salesOrderIds: z.array(id).max(50).default([]),
		payee: text(300),
		purchaserName: text(100),
		contractReference: z
			.string()
			.trim()
			.min(1, "请填写关联合同号")
			.max(500)
			.nullish(),
		ownerId: id.nullish(),
		approverId: id.nullish(),
		currency,
		amount: decimal(18, 4).refine(positive, "请款金额须大于 0"),
		applyDate: date,
		dueDate: date.nullish(),
		reason: text(2000),
		notes: text(5000),
	})
	.refine((value) => !value.id === !value.version, "编辑须提供当前版本")
	.refine(
		(value) => !!(value.supplierId || value.purchaseOrderId || value.payee),
		"请填写收款单位",
	)
	.refine(
		(value) => !value.dueDate || value.dueDate >= value.applyDate,
		"要求付款日期不能早于申请日期",
	)
	.refine(
		(value) => new Set(value.salesOrderIds).size === value.salesOrderIds.length,
		"销售订单不能重复",
	);

export const paymentRequestSubmitInput = z.object({
	id,
	version,
	approverId: id,
	backupApproverId: id.nullish(),
});

export const paymentRequestTransitionInput = z.object({
	id,
	version,
	action: z.enum(paymentRequestTransitions),
	note: text(2000),
});

export const supplierPaymentInput = z.object({
	id,
	version,
	currency: currency.optional(),
	amount: decimal(18, 4).refine(positive, "付款金额须大于 0"),
	paymentDate: date,
	exchangeRate: decimal(18, 8).refine(positive).nullish(),
	method: text(100),
	reference: text(200),
	fundAccountId: id.nullish(),
	notes: text(2000),
});

export const supplierPaymentVoidInput = z.object({
	paymentId: id,
	reason: z.string().trim().min(1, "请填写作废原因").max(2000),
});

export type PaymentRequestStatus = (typeof paymentRequestStatuses)[number];
export type PaymentRequestTransition =
	(typeof paymentRequestTransitions)[number];
export type PaymentRequestAction =
	| PaymentRequestTransition
	| "edit"
	| "submit"
	| "pay";
export type PaymentRequestSaveInput = z.infer<typeof paymentRequestSaveInput>;
