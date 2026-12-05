export function keyedOccurrences<T>(
	values: readonly T[],
	describe: (value: T) => string,
) {
	const counts = new Map<string, number>();
	return values.map((value) => {
		const description = describe(value);
		const occurrence = counts.get(description) ?? 0;
		counts.set(description, occurrence + 1);
		return { key: JSON.stringify([description, occurrence]), value };
	});
}
