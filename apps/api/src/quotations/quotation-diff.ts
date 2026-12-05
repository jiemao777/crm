import { Prisma } from "@crm/db";

export function quotationChanges(
	before: Record<string, string | null>,
	after: Record<string, string | null>,
) {
	return Object.entries(after).flatMap(([field, value]) => {
		const original = before[field] ?? null;
		if (original === value) return [];
		const numeric =
			["exchangeRate", "quantity", "unitPrice", "lineTotal"].includes(field) &&
			original !== null &&
			value !== null;
		const base = numeric ? new Prisma.Decimal(original) : null;
		if (base && value !== null && base.eq(value)) return [];
		const percent =
			base && !base.isZero() && value !== null
				? new Prisma.Decimal(value)
						.minus(base)
						.div(base)
						.times(100)
						.toDecimalPlaces(4)
						.toString()
				: null;
		return [{ field, before: original, after: value, percent }];
	});
}
