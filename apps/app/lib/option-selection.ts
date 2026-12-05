export type NamedOption = { id: string; name: string };

export function filterOptionsByName<T extends NamedOption>(
	options: readonly T[],
	query: string,
): T[] {
	const needle = query.trim().toLocaleLowerCase();
	if (!needle) return [...options];
	return options.filter((option) =>
		option.name.toLocaleLowerCase().includes(needle),
	);
}

export function toggleSelection(
	selected: readonly string[],
	id: string,
	checked: boolean,
): string[] {
	if (checked) return [...new Set([...selected, id])];
	return selected.filter((value) => value !== id);
}
