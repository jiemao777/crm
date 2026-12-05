import { z } from "zod";
import {
	currency,
	date,
	decimal,
	positive,
} from "../payment-requests/payment-requests.contracts";
import { listInput } from "../trpc/list-input";

const id = z.string().trim().min(1).max(200);
const text = (size: number) => z.string().trim().max(size).nullish();
const version = z.number().int().positive().max(2_147_483_646);
const amount = decimal(14, 2).refine(positive, "金额须大于 0");

const allocation = z.object({
	salesOrderId: id,
	orderAmount: amount,
	receiptAmount: amount,
});
const allocations = z
	.array(allocation)
	.max(50)
	.refine(
		(rows) => new Set(rows.map((row) => row.salesOrderId)).size === rows.length,
		"同一张订单在一次核销中只能出现一次",
	);

export const receiptListInput = listInput.extend({
	companyId: id.optional(),
	state: z.enum(["active", "unallocated", "voided", "all"]).default("active"),
});

export const receiptDetailInput = z.object({ id });

export const receiptOptionsInput = z.object({
	companyQuery: z.string().trim().max(200).optional(),
	companyId: id.optional(),
	sampleCurrency: currency.optional(),
});

export const receiptCreateInput = z
	.object({
		companyId: id,
		receiptDate: date,
		currency,
		amount,
		fundAccountId: id,
		method: text(100),
		bankReference: text(200),
		notes: text(2000),
		sampleId: id.optional(),
		requestKey: z.uuidv4().optional(),
		allocations: allocations.default([]),
	})
	.refine(
		(input) =>
			!input.sampleId ||
			(Boolean(input.requestKey) && input.allocations.length === 0),
		"样品收款须独立登记，再按申请核销",
	);

export const receiptAllocateInput = z.object({
	id,
	version,
	allocations: allocations.refine(
		(rows) => rows.length > 0,
		"请至少核销一张订单",
	),
});

export const receiptVoidInput = z.object({
	id,
	version,
	reason: z.string().trim().min(1, "请填写作废原因").max(2000),
});

export const sampleFeeDetailInput = z.object({ sampleId: id });

export const sampleFeeConfigureInput = z
	.object({
		sampleId: id,
		version,
		feeAmount: decimal(14, 2).nullable(),
		feeCurrency: currency.nullable(),
		feeCreditEligible: z.boolean(),
	})
	.refine(
		(input) =>
			input.feeAmount === null
				? input.feeCurrency === null && !input.feeCreditEligible
				: input.feeCurrency !== null &&
					(!input.feeCreditEligible || positive(input.feeAmount)),
		"请填写样品费和币种，允许抵扣时金额须大于零",
	);

export const sampleCreditOptionsInput = z.object({ companyId: id, currency });
export const sampleReceiptLinkInput = z.object({ sampleId: id, id, version });
export const sampleCreditQueueInput = listInput.extend({
	orderId: id.optional(),
});
export const sampleCreditFulfillInput = z.object({ id, version });
export const sampleCreditRejectInput = sampleCreditFulfillInput.extend({
	reason: z.string().trim().min(1, "请填写原因").max(2000),
});
export const sampleCreditReverseInput = sampleCreditRejectInput.extend({
	allocationId: id,
});

export type ReceiptAllocationInput = z.infer<typeof allocation>;
