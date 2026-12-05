export function uniqueIdentityIndex<T>(
	rows: readonly T[],
	keyFor: (row: T) => string | null | undefined,
) {
	const unique = new Map<string, T>();
	const ambiguous = new Set<string>();
	for (const row of rows) {
		const key = keyFor(row)?.trim().toLowerCase();
		if (!key || ambiguous.has(key)) continue;
		if (unique.has(key)) {
			unique.delete(key);
			ambiguous.add(key);
		} else unique.set(key, row);
	}
	return { unique, ambiguous };
}
