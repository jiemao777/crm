import Decimal from "decimal.js-light";

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export function adjustedQuotePrice(
	price: string,
	mode: "rate" | "percent" | "fee",
	value: string,
	priorRate?: string,
) {
	const unit = new Money(price);
	const factor = new Money(value);
	const changed =
		mode === "rate"
			? unit.times(priorRate!).div(factor)
			: mode === "percent"
				? unit.times(factor.div(100).plus(1))
				: unit.plus(factor);
	if (changed.isNegative()) throw new Error("调整后单价不能为负数");
	return changed.toDecimalPlaces(4).toString();
}
export function quoteLineTotal(quantity: string, price: string, places = 4) {
	return new Money(quantity).times(price).toFixed(places);
}
export function quoteTotals(values: string[], before: string) {
	const total = values.reduce((sum, v) => sum.plus(v), new Money(0));
	const delta = total.minus(before);
	return {
		total: total.toFixed(4),
		delta: delta.toFixed(4),
		percent: new Money(before).isZero()
			? null
			: delta.div(before).times(100).toFixed(2),
	};
}
