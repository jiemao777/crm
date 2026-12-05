import { Prisma } from "@crm/db";

type Decimal = Prisma.Decimal;

export type OrderCnySource = {
	currency: string;
	totalAmount: Decimal;
	exchangeRate: Decimal | null;
	additionCostAmount: Decimal | null;
	importedReceivedCny: Decimal | null;
	importedOutstandingCny: Decimal | null;
	receivedPayments: Decimal[];
};

export type OrderCny = {
	rate: Decimal;
	amount: Decimal;
	received: Decimal;
	outstanding: Decimal;
	product: Decimal;
	addition: Decimal;
};

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);

const money = (value: Decimal) =>
	value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export function orderRate(
	currency: string,
	exchangeRate: Decimal | null,
): Decimal | null {
	if (exchangeRate !== null) return exchangeRate;
	return currency.toUpperCase() === "CNY" ? HUNDRED : null;
}

export function orderAmountCny(
	currency: string,
	totalAmount: Decimal,
	exchangeRate: Decimal | null,
): number | null {
	const rate = orderRate(currency, exchangeRate);
	if (rate === null) return null;
	const amount = money(totalAmount.times(rate).dividedBy(HUNDRED));
	return amount.times(100).toNumber();
}

export function orderCny(source: OrderCnySource): OrderCny | null {
	const rate = orderRate(source.currency, source.exchangeRate);
	if (rate === null) return null;
	const convert = (value: Decimal) => value.times(rate).dividedBy(HUNDRED);
	const amount = money(convert(source.totalAmount));
	const additionCost = source.additionCostAmount ?? ZERO;
	const localReceived = source.receivedPayments.reduce(
		(sum, payment) => sum.plus(money(convert(payment))),
		ZERO,
	);
	const received = (source.importedReceivedCny ?? ZERO).plus(localReceived);
	const outstanding =
		source.importedOutstandingCny === null
			? Prisma.Decimal.max(amount.minus(received), ZERO)
			: source.importedOutstandingCny.minus(localReceived);
	return {
		rate,
		amount,
		received,
		outstanding,
		product: convert(source.totalAmount.minus(additionCost)),
		addition: convert(additionCost),
	};
}

export type OrderCnySummary = {
	totalCents: number;
	receivedCents: number;
	outstandingCents: number;
	productTotalCents: number;
	additionCostCents: number;
	unconvertedCount: number;
};

export function summarizeOrderCny(sources: OrderCnySource[]): OrderCnySummary {
	let amount = ZERO;
	let received = ZERO;
	let outstanding = ZERO;
	let product = ZERO;
	let addition = ZERO;
	let unconvertedCount = 0;
	for (const source of sources) {
		const value = orderCny(source);
		if (value === null) {
			unconvertedCount += 1;
			continue;
		}
		amount = amount.plus(value.amount);
		received = received.plus(value.received);
		outstanding = outstanding.plus(value.outstanding);
		product = product.plus(value.product);
		addition = addition.plus(value.addition);
	}
	const cents = (value: Decimal) => money(value).times(100).toNumber();
	return {
		totalCents: cents(amount),
		receivedCents: cents(received),
		outstandingCents: cents(outstanding),
		productTotalCents: cents(product),
		additionCostCents: cents(addition),
		unconvertedCount,
	};
}
