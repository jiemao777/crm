import { Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { reserveWorkflowNumber } from "../access/workflow-number";
import type {
	PurchaseAction,
	PurchaseOrderSaveInput,
	PurchaseOrderStatus,
	PurchaseTransition,
} from "./purchase-orders.contracts";

const CurrencyDecimal = Prisma.Decimal.clone({ precision: 60 });
const decimal = (value: string | number) => new CurrencyDecimal(value);
const cents = (value: Prisma.Decimal, scale = 2) =>
	value.toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP);
const maximum = decimal("100000000000000");

function checkedAmount(value: Prisma.Decimal): Prisma.Decimal {
	if (value.gte(maximum))
		throw new BadRequestException("采购金额超出可保存范围");
	return value;
}

function lockedRate(currency: string, input: string | null | undefined) {
	if (currency === "CNY") {
		if (input && !decimal(input).eq(100))
			throw new BadRequestException("人民币汇率固定为每 100 CNY 折 100 CNY");
		return decimal(100);
	}
	if (!input)
		throw new BadRequestException(`缺少 ${currency} 的人民币折算汇率`);
	return decimal(input);
}

export const cleanPurchaseText = (value: string | null | undefined) =>
	value || null;

export function purchaseAmounts(input: PurchaseOrderSaveInput) {
	const exchangeRate = lockedRate(input.currency, input.exchangeRate);
	const shippingCost = decimal(input.shippingCost);
	const taxRate = decimal(input.taxRate);
	const amounts = input.items.map((item, index) => {
		const rate = lockedRate(
			item.currency,
			item.currency === input.currency
				? exchangeRate.toString()
				: item.exchangeRate,
		);
		if (
			item.currency === input.currency &&
			item.exchangeRate &&
			!decimal(item.exchangeRate).eq(exchangeRate)
		)
			throw new BadRequestException("与采购单币种相同的明细须使用采购单汇率");
		const quantity = decimal(item.quantity);
		const unitPrice = decimal(item.unitPrice);
		const amount = checkedAmount(cents(quantity.mul(unitPrice), 4));
		return {
			lineNo: index + 1,
			productName: item.productName,
			specification: cleanPurchaseText(item.specification),
			supplierSku: cleanPurchaseText(item.supplierSku),
			hsCode: cleanPurchaseText(item.hsCode),
			unit: cleanPurchaseText(item.unit),
			notes: cleanPurchaseText(item.notes),
			productId: item.productId ?? null,
			supplierProductId: item.supplierProductId ?? null,
			salesOrderItemId: item.salesOrderItemId ?? null,
			currency: item.currency,
			quantity,
			unitPrice,
			amount,
			exchangeRate: rate,
			baseAmount: checkedAmount(cents(amount.mul(rate).div(100))),
		};
	});
	const subtotal = checkedAmount(
		cents(
			amounts.reduce(
				(total, item) =>
					total.add(
						item.currency === input.currency
							? item.amount
							: item.amount.mul(item.exchangeRate).div(exchangeRate),
					),
				decimal(0),
			),
			4,
		),
	);
	const taxAmount = checkedAmount(cents(subtotal.mul(taxRate).div(100), 4));
	const totalAmount = checkedAmount(subtotal.add(shippingCost).add(taxAmount));
	const baseTotalAmount = checkedAmount(
		amounts.reduce(
			(total, item) => total.add(item.baseAmount),
			cents(shippingCost.mul(exchangeRate).div(100)).add(
				cents(taxAmount.mul(exchangeRate).div(100)),
			),
		),
	);
	return {
		header: {
			exchangeRate,
			subtotal,
			shippingCost,
			taxRate,
			taxAmount,
			totalAmount,
			baseTotalAmount,
		},
		items: amounts,
	};
}

export const transitionTarget: Record<PurchaseTransition, PurchaseOrderStatus> =
	{
		approve: "APPROVED",
		reject: "REJECTED",
		reopen: "DRAFT",
		place: "ORDERED",
		dispatch: "IN_TRANSIT",
		deliver: "DELIVERED",
		complete: "COMPLETED",
		cancel: "CANCELLED",
	};

const editableActions: Record<PurchaseOrderStatus, PurchaseAction[]> = {
	DRAFT: ["edit", "submit", "cancel"],
	PENDING_APPROVAL: ["cancel"],
	APPROVED: ["place", "cancel"],
	REJECTED: ["reopen", "cancel"],
	ORDERED: ["dispatch", "deliver", "cancel"],
	IN_TRANSIT: ["deliver"],
	DELIVERED: ["complete"],
	COMPLETED: [],
	CANCELLED: [],
	HISTORICAL: [],
};

const exportableStatuses: PurchaseOrderStatus[] = [
	"APPROVED",
	"ORDERED",
	"IN_TRANSIT",
	"DELIVERED",
	"COMPLETED",
	"HISTORICAL",
];

export function purchaseActions(
	order: {
		status: PurchaseOrderStatus;
		legacySource: string | null;
		ownerId: string | null;
		submittedById: string | null;
		approverId: string | null;
		backupApproverId: string | null;
	},
	userId: string,
	grants: { edit: boolean; approve: boolean; exportPdf: boolean },
) {
	const actions: PurchaseAction[] = [];
	if (!order.legacySource) {
		if (grants.edit) actions.push(...editableActions[order.status]);
		if (
			order.status === "PENDING_APPROVAL" &&
			grants.approve &&
			order.ownerId !== userId &&
			order.submittedById !== userId &&
			(order.approverId === userId || order.backupApproverId === userId)
		)
			actions.push("approve", "reject");
	}
	if (grants.exportPdf && exportableStatuses.includes(order.status))
		actions.push("export");
	return actions;
}

export function reservePurchaseNumber(
	tx: Pick<Prisma.TransactionClient, "$queryRaw">,
	orderDate: string,
) {
	return reserveWorkflowNumber(tx, "PO", orderDate);
}
