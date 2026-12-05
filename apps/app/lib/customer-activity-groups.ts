export function newestMailFirst<
	T extends { id: string; sentAt: string | Date },
>(messages: readonly T[]): T[] {
	return [...messages].sort(
		(a, b) =>
			new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime() ||
			a.id.localeCompare(b.id),
	);
}

export function activityYears<
	T extends {
		createdAt: string | Date;
		occurredAt?: string | Date | null;
		calendarEvent?: { isAllDay: boolean; startsAt: string | Date } | null;
	},
>(entries: readonly T[], timeZone: string) {
	const format = new Intl.DateTimeFormat("en-US", {
		year: "numeric",
		timeZone,
	});
	const groups = new Map<string, T[]>();
	for (const entry of entries) {
		const year = entry.calendarEvent?.isAllDay
			? new Date(entry.calendarEvent.startsAt).getUTCFullYear().toString()
			: format.format(new Date(entry.occurredAt ?? entry.createdAt));
		const current = groups.get(year) ?? [];
		current.push(entry);
		groups.set(year, current);
	}
	return [...groups]
		.sort(([a], [b]) => Number(b) - Number(a))
		.map(([year, items]) => ({ year, entries: items }));
}

export function mergeActivityRows<
	T extends { id: string; occurredAt: string | Date },
>(rows: readonly T[]): T[] {
	return [...new Map(rows.map((row) => [row.id, row])).values()].sort(
		(a, b) =>
			new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime() ||
			a.id.localeCompare(b.id),
	);
}

export function attachmentSize(bytes: number | null): string {
	if (bytes === null) return "";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
