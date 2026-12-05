export function customerSelectionKey(input: Record<string, unknown>): string {
	return JSON.stringify(
		Object.entries(input)
			.filter(([key]) => !["page", "pageSize", "sort", "dir"].includes(key))
			.sort(([left], [right]) => left.localeCompare(right)),
	);
}

export function customerSelectionIds(
	selection: { key: string; ids: string[] } | null,
	key: string,
): string[] {
	return selection?.key === key ? selection.ids : [];
}
