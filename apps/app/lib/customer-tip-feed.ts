export function mergeCustomerTips<
	T extends { id: string; at: string | Date | null },
>(groups: readonly (readonly T[])[]): T[] {
	const rows = new Map<string, T>();
	for (const group of groups)
		for (const row of group) if (!rows.has(row.id)) rows.set(row.id, row);
	const time = (value: T["at"]) => {
		const result = value === null ? NaN : new Date(value).getTime();
		return Number.isFinite(result) ? result : -Infinity;
	};
	return [...rows.values()].sort(
		(a, b) => time(b.at) - time(a.at) || a.id.localeCompare(b.id),
	);
}
