import type { Prisma } from "@crm/db";

type Database = Pick<
	Prisma.TransactionClient,
	"orderExchangeRate" | "orderExchangeRateRule"
>;

export const ORDER_EXCHANGE_RATE_RULE_ID = "sales-order";
export const DEFAULT_APPRECIATION_THRESHOLD_PERCENT = "1";

export function exchangeRateDay(date: Date) {
	return date.toISOString().slice(0, 10);
}

export async function readOrderExchangeRateRule(db: Database) {
	return (
		(await db.orderExchangeRateRule.findUnique({
			where: { id: ORDER_EXCHANGE_RATE_RULE_ID },
			select: { enabled: true, version: true },
		})) ?? { enabled: true, version: 0 }
	);
}

export function findEffectiveExchangeRate(
	db: Pick<Database, "orderExchangeRate">,
	currency: string,
	day: string,
) {
	return db.orderExchangeRate.findFirst({
		where: { currency, effectiveDate: { lte: new Date(day) } },
		orderBy: { effectiveDate: "desc" },
		select: { rate: true, effectiveDate: true },
	});
}

export async function resolveOrderExchangeRate(
	db: Database,
	currency: string,
	date: Date,
) {
	const code = currency.trim().toUpperCase();
	if (code === "CNY")
		return { rate: 100, effectiveDate: null, source: "fixed" as const };
	const rule = await readOrderExchangeRateRule(db);
	if (!rule.enabled)
		return { rate: null, effectiveDate: null, source: "disabled" as const };
	const row = await findEffectiveExchangeRate(db, code, exchangeRateDay(date));
	return row
		? {
				rate: row.rate.toNumber(),
				effectiveDate: exchangeRateDay(row.effectiveDate),
				source: "table" as const,
			}
		: { rate: null, effectiveDate: null, source: "missing" as const };
}

export async function snapshotOrderExchangeRate(
	db: Database,
	currency: string,
	orderDate: Date | null,
	manualRate: number | null | undefined,
) {
	if (currency.trim().toUpperCase() === "CNY") return 100;
	if (manualRate !== undefined) return manualRate;
	if (!orderDate) return null;
	return (await resolveOrderExchangeRate(db, currency, orderDate)).rate;
}
