import type { ExchangeRatePillGroup } from "@crm/ui/components/exchange-rate-pill";

const STORED_RATE_UNITS = 100;
const symbols: Record<string, string> = { USD: "$", EUR: "€" };

type ExchangeRate = {
	currency: string;
	rate?: number | null;
	effectiveDate?: string | null;
};

export function exchangeRateGroups(values: ExchangeRate[]) {
	const groups: ExchangeRatePillGroup[] = [];
	for (const { currency, rate, effectiveDate } of values) {
		if (rate == null) continue;
		const day = effectiveDate?.slice(5) ?? "";
		const entry = {
			currency,
			symbol: symbols[currency] ?? currency.slice(0, 1),
			value: (rate / STORED_RATE_UNITS).toFixed(4),
		};
		const group = groups.find((item) => item.effectiveDate === day);
		if (group) group.rates.push(entry);
		else groups.push({ effectiveDate: day, rates: [entry] });
	}
	return groups;
}
