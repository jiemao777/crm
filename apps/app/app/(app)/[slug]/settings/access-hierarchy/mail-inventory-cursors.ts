const cursorKeys = [
	"cursor",
	"accountCursor",
	"legacyGrantCursor",
	"accountGrantCursor",
	"legacyShareCursor",
	"googleCursor",
] as const;

export type InventoryCursorKey = (typeof cursorKeys)[number];
export type InventoryCursorHistories = Partial<
	Record<InventoryCursorKey, string[]>
>;

export function inventoryQueryCursors(histories: InventoryCursorHistories) {
	const cursors: Partial<Record<InventoryCursorKey, string>> = {};
	for (const key of cursorKeys) {
		const value = histories[key]?.at(-1);
		if (value) cursors[key] = value;
	}
	return cursors;
}

export function resetInventoryMemberCursors(
	histories: InventoryCursorHistories,
): InventoryCursorHistories {
	return histories.cursor?.length ? { cursor: [...histories.cursor] } : {};
}

export function previousInventoryPage(
	histories: InventoryCursorHistories,
	key: InventoryCursorKey,
): InventoryCursorHistories {
	return { ...histories, [key]: histories[key]?.slice(0, -1) ?? [] };
}

export function nextInventoryPage(
	histories: InventoryCursorHistories,
	key: InventoryCursorKey,
	nextCursor: string | null,
): InventoryCursorHistories {
	if (!nextCursor) return histories;
	return { ...histories, [key]: [...(histories[key] ?? []), nextCursor] };
}
