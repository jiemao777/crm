const MAX_TEXT = 4000;
const MAX_DEPTH = 5;

export type ActivityOrder = "newest" | "oldest";

export function activitySearchText(value: unknown, depth = 0): string {
	if (depth > MAX_DEPTH) return "";
	if (typeof value === "string") return value.slice(0, MAX_TEXT);
	if (typeof value === "number" || typeof value === "boolean")
		return String(value);
	if (Array.isArray(value))
		return value.map((item) => activitySearchText(item, depth + 1)).join(" ");
	if (value && typeof value === "object")
		return Object.values(value as Record<string, unknown>)
			.map((item) => activitySearchText(item, depth + 1))
			.join(" ");
	return "";
}

export function activityMatches(text: string, query: string): boolean {
	const needle = query.trim().toLocaleLowerCase();
	if (!needle) return true;
	return text.toLocaleLowerCase().includes(needle);
}

export function orderActivityRows<T extends { occurredAt: string | Date }>(
	rows: readonly T[],
	order: ActivityOrder,
): T[] {
	const sorted = [...rows].sort(
		(a, b) =>
			new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
	);
	return order === "oldest" ? sorted.reverse() : sorted;
}

export function orderActivityYears<T>(
	groups: readonly { year: string; entries: T[] }[],
	order: ActivityOrder,
): { year: string; entries: T[] }[] {
	const ordered = [...groups];
	return order === "oldest" ? ordered.reverse() : ordered;
}
