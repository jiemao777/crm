import { Prisma } from "@crm/db";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { BadRequestException } from "@nestjs/common";
import { orderCny, orderRate } from "../deals/order-cny";
import {
	financeDecimal,
	roundMoney,
} from "../payment-requests/payment-requests.logic";
import type { ReceiptAllocationInput } from "./receipts.contracts";

export function receivableOrderWhere(
	companyId?: string,
): Prisma.SalesOrderWhereInput {
	return {
		legacySource: null,
		status: { notIn: ["CANCELLED", "DRAFT"] },
		...(companyId ? { companyId } : {}),
		company: { is: { AND: [activeCustomerScope(), { poolState: "PRIVATE" }] } },
	};
}

export const receivableOrderSelect = {
	id: true,
	orderNumber: true,
	orderName: true,
	orderDate: true,
	currency: true,
	totalAmount: true,
	exchangeRate: true,
	additionCostAmount: true,
	importedReceivedCny: true,
	importedOutstandingCny: true,
	companyId: true,
	payments: { where: { receivedAt: { not: null } }, select: { amount: true } },
} satisfies Prisma.SalesOrderSelect;

export type ReceivableOrder = Prisma.SalesOrderGetPayload<{
	select: typeof receivableOrderSelect;
}>;

export function orderBalance(order: ReceivableOrder) {
	const received = order.payments.reduce(
		(sum, payment) => sum.plus(payment.amount),
		financeDecimal(0),
	);
	const rate = orderRate(order.currency, order.exchangeRate);
	const cny = orderCny({
		...order,
		receivedPayments: order.payments.map((payment) => payment.amount),
	});
	if (order.importedOutstandingCny !== null && rate && cny) {
		const outstanding = roundMoney(cny.outstanding.mul(100).div(rate));
		return {
			received: roundMoney(
				financeDecimal(order.totalAmount).minus(outstanding),
			),
			outstanding,
			outstandingCny: cny.outstanding,
		};
	}
	const outstanding = Prisma.Decimal.max(
		financeDecimal(order.totalAmount).minus(received),
		0,
	);
	return {
		received,
		outstanding,
		outstandingCny: cny ? cny.outstanding : null,
	};
}

export function summarizeReceivables(orders: ReceivableOrder[]) {
	let orderCount = 0;
	let unconvertedCount = 0;
	let outstandingCny = financeDecimal(0);
	for (const order of orders) {
		const balance = orderBalance(order);
		if (!balance.outstanding.gt(0)) continue;
		orderCount += 1;
		if (balance.outstandingCny === null) unconvertedCount += 1;
		else outstandingCny = outstandingCny.plus(balance.outstandingCny);
	}
	return {
		orderCount,
		unconvertedCount,
		outstandingCents: roundMoney(outstandingCny).times(100).toNumber(),
	};
}

export function checkAllocations(
	receipt: {
		currency: string;
		amount: Prisma.Decimal;
		allocated: Prisma.Decimal;
	},
	rows: ReceiptAllocationInput[],
	orders: Map<string, ReceivableOrder>,
) {
	let total = financeDecimal(receipt.allocated);
	for (const row of rows) {
		const order = orders.get(row.salesOrderId);
		if (!order)
			throw new BadRequestException("核销订单不存在、已取消或不属于该客户");
		const orderAmount = financeDecimal(row.orderAmount);
		const receiptAmount = financeDecimal(row.receiptAmount);
		if (order.currency === receipt.currency && !orderAmount.eq(receiptAmount))
			throw new BadRequestException(
				`订单 ${order.orderNumber} 与收款同为 ${order.currency}，核销金额与实收分摊须一致`,
			);
		const { outstanding } = orderBalance(order);
		if (orderAmount.gt(outstanding))
			throw new BadRequestException(
				`订单 ${order.orderNumber} 核销 ${orderAmount.toString()} ${order.currency} 超过待收 ${outstanding.toString()}`,
			);
		total = total.plus(receiptAmount);
	}
	if (total.gt(receipt.amount))
		throw new BadRequestException(
			`核销合计 ${total.toString()} ${receipt.currency} 超过收款金额 ${financeDecimal(receipt.amount).toString()}`,
		);
	return total;
}
