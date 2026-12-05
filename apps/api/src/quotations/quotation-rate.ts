import { Prisma } from "@crm/db";
import {
	exchangeRateDay,
	findEffectiveExchangeRate,
} from "../deals/order-exchange-rate";

type QuoteDates = {
	currency: string;
	exchangeRate: Prisma.Decimal | null;
	quotationDate: Date | null;
	createdAt: Date;
};
type Rate = { currency: string; effectiveDate: Date; rate: Prisma.Decimal };

const shanghaiCalendar = new Intl.DateTimeFormat("sv-SE", {
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	timeZone: "Asia/Shanghai",
});

export function shanghaiDay(instant: Date) {
	return shanghaiCalendar.format(instant);
}

export async function lockQuotationExchangeRate(
	db: Pick<Prisma.TransactionClient, "orderExchangeRate">,
	currency: string,
	quoteDay: string | null,
	enteredRate?: string | null,
): Promise<string | null> {
	if (currency === "CNY") return "100";
	if (enteredRate != null) return enteredRate;
	if (!quoteDay) return null;
	const row = await findEffectiveExchangeRate(db, currency, quoteDay);
	return row?.rate.toString() ?? null;
}

export function quotationRate(
	quote: QuoteDates,
	ratesDescending: Rate[],
	now: Date,
) {
	const today = shanghaiDay(now);
	const day =
		(quote.quotationDate && exchangeRateDay(quote.quotationDate)) ??
		shanghaiDay(quote.createdAt);
	const fixed = quote.currency === "CNY";
	const applicable = (date: string) =>
		ratesDescending.find(
			(row) =>
				row.currency === quote.currency &&
				exchangeRateDay(row.effectiveDate) <= date,
		);
	const baseline = fixed
		? new Prisma.Decimal(100)
		: (quote.exchangeRate ?? applicable(day)?.rate);
	const latest = fixed ? undefined : applicable(today);
	const current = fixed ? new Prisma.Decimal(100) : latest?.rate;
	const deviation =
		baseline?.gt(0) && current
			? current.minus(baseline).div(baseline).times(100)
			: null;
	const daysElapsed = (Date.parse(today) - Date.parse(day)) / 86400000;
	const status =
		daysElapsed > 30
			? "EXPIRED"
			: deviation?.abs().gte(1)
				? "RATE_CHANGED"
				: "OK";
	return {
		quotedRate: baseline?.toFixed(4) ?? null,
		quotedRateSource:
			fixed || quote.exchangeRate ? "quotation" : baseline ? "table" : null,
		currentRate: current?.toFixed(4) ?? null,
		currentRateDate: latest ? exchangeRateDay(latest.effectiveDate) : null,
		deviationPercent: deviation?.toString() ?? null,
		daysElapsed,
		status,
	};
}
