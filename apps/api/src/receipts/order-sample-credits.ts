import { Prisma } from "@crm/db";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { financeDecimal } from "../payment-requests/payment-requests.logic";

type Tx = Prisma.TransactionClient;

export const sampleFeeBalanceSelect = {
	amount: true,
	balance: { select: { allocated: true, unallocated: true } },
} satisfies Prisma.ReceiptSelect;

export function sumSampleFeeBalances(
	receipts: Array<
		Prisma.ReceiptGetPayload<{ select: typeof sampleFeeBalanceSelect }>
	>,
) {
	return receipts.reduce(
		(sum, receipt) => ({
			received: sum.received.plus(receipt.amount),
			applied: sum.applied.plus(receipt.balance?.allocated ?? 0),
			available: sum.available.plus(
				receipt.balance?.unallocated ?? receipt.amount,
			),
		}),
		{
			received: financeDecimal(0),
			applied: financeDecimal(0),
			available: financeDecimal(0),
		},
	);
}

export async function replaceOrderSampleCreditRequests(
	tx: Tx,
	userId: string,
	input: {
		orderId: string;
		companyId: string;
		currency: string;
		sampleCreditRequests: { sampleId: string; amount: string }[];
	},
) {
	const desired = new Map(
		input.sampleCreditRequests.map((row) => [row.sampleId, row]),
	);
	if (desired.size !== input.sampleCreditRequests.length)
		throw new BadRequestException("同一样品只能提交一笔待核销申请");
	const current = await tx.sampleFeeCreditRequest.findMany({
		where: { salesOrderId: input.orderId, status: "PENDING" },
		select: { id: true, sampleId: true, amount: true, currency: true },
	});
	const cancelled = current.filter((row) => {
		const requested = desired.get(row.sampleId);
		if (
			!requested ||
			row.currency !== input.currency ||
			!row.amount.eq(requested.amount)
		)
			return true;
		desired.delete(row.sampleId);
		return false;
	});
	const abandoned = cancelled.map((row) => row.id);
	if (abandoned.length)
		await tx.sampleFeeCreditRequest.updateMany({
			where: { id: { in: abandoned }, status: "PENDING" },
			data: {
				status: "CANCELLED",
				resolvedById: userId,
				resolvedAt: new Date(),
				reason: "业务员更新了抵扣申请",
				version: { increment: 1 },
			},
		});
	if (!desired.size) return;
	const samples = await tx.sample.findMany({
		where: {
			id: { in: [...desired.keys()] },
			companyId: input.companyId,
			archivedAt: null,
			feeCreditEligible: true,
			feeCurrency: input.currency,
		},
		select: {
			id: true,
			receipts: { where: { voidedAt: null }, select: sampleFeeBalanceSelect },
		},
	});
	if (samples.length !== desired.size)
		throw new BadRequestException("仅可申请抵扣本客户同币种的有效样品费");
	await tx.sampleFeeCreditRequest.createMany({
		data: samples.map((sample) => {
			const request = desired.get(sample.id);
			if (!request)
				throw new BadRequestException("仅可申请抵扣本客户同币种的有效样品费");
			const amount = financeDecimal(request.amount);
			if (
				!amount.gt(0) ||
				amount.gt(sumSampleFeeBalances(sample.receipts).available)
			)
				throw new BadRequestException("样品费申请金额超过可抵余额");
			return {
				salesOrderId: input.orderId,
				sampleId: sample.id,
				currency: input.currency,
				amount,
				requestedById: userId,
			};
		}),
	});
}

export async function guardOrderSampleCreditsForChange(
	tx: Tx,
	userId: string,
	input: { orderId: string; cancel?: boolean; currency?: string },
) {
	if (input.cancel) {
		const active = await tx.receiptAllocation.findFirst({
			where: {
				salesOrderId: input.orderId,
				paymentId: { not: null },
				sampleFeeCreditRequestId: { not: null },
			},
			select: { id: true },
		});
		if (active) throw new ConflictException("请先由财务撤销样品费抵扣");
		await tx.sampleFeeCreditRequest.updateMany({
			where: { salesOrderId: input.orderId, status: "PENDING" },
			data: {
				status: "CANCELLED",
				reason: "销售订单已取消",
				resolvedById: userId,
				resolvedAt: new Date(),
				version: { increment: 1 },
			},
		});
	}
	if (
		input.currency &&
		(await tx.sampleFeeCreditRequest.findFirst({
			where: {
				salesOrderId: input.orderId,
				currency: { not: input.currency },
				status: { in: ["PENDING", "APPLIED"] },
			},
			select: { id: true },
		}))
	)
		throw new ConflictException("请先取消或撤销样品费抵扣申请，再变更币种");
}

export async function listOrderSampleCreditRequests(tx: Tx, orderId: string) {
	const rows = await tx.sampleFeeCreditRequest.findMany({
		where: { salesOrderId: orderId },
		orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		select: {
			id: true,
			sampleId: true,
			sample: { select: { product: true } },
			amount: true,
			status: true,
			currency: true,
			reason: true,
			allocations: {
				where: { paymentId: { not: null } },
				select: { orderAmount: true },
			},
		},
	});
	return rows.map(({ sample, amount, allocations, ...row }) => ({
		...row,
		label: sample.product,
		amount: amount.toString(),
		appliedAmount: allocations
			.reduce((sum, item) => sum.plus(item.orderAmount), financeDecimal(0))
			.toString(),
	}));
}
