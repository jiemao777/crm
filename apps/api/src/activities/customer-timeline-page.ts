import type { CustomerTimelineInput } from "./activities.contracts";

export type CustomerTimelineIndex = {
	id: string;
	key: string;
	kind: "activity" | "mail";
	at: Date;
	year: string;
	month: string;
	type: string;
	completed: boolean;
};

export function customerTimelinePage(
	rows: CustomerTimelineIndex[],
	input: CustomerTimelineInput,
	now = new Date(),
) {
	const groupingAt = input.cursor?.groupingAt ?? now.toISOString();
	const currentParts = new Intl.DateTimeFormat("en", {
		timeZone: input.timeZone,
		year: "numeric",
		month: "2-digit",
	}).formatToParts(new Date(groupingAt));
	const currentYear = currentParts.find((part) => part.type === "year")?.value;
	const currentMonth = currentParts.find(
		(part) => part.type === "month",
	)?.value;
	const groupFor = (row: CustomerTimelineIndex) =>
		row.year !== currentYear
			? { key: `year:${row.year}`, label: row.year }
			: {
					key: `month:${row.year}-${row.month}`,
					label: row.month === currentMonth ? "recent" : row.month,
				};
	const counts = {
		all: rows.length,
		notes: 0,
		email: 0,
		meetings: 0,
		upcoming: 0,
		done: 0,
	};
	const matches = (
		row: CustomerTimelineIndex,
		filter: CustomerTimelineInput["filter"],
	) => {
		switch (filter) {
			case "all":
				return true;
			case "email":
				return row.kind === "mail";
			case "notes":
				return (
					row.kind === "activity" &&
					["NOTE", "CALL", "EMAIL", "MEETING"].includes(row.type)
				);
			case "meetings":
				return row.kind === "activity" && row.type === "MEETING";
			case "upcoming":
				return row.type === "TASK" && !row.completed;
			case "done":
				return row.type === "TASK" && row.completed;
		}
	};
	for (const row of rows) {
		for (const filter of [
			"notes",
			"email",
			"meetings",
			"upcoming",
			"done",
		] as const) {
			if (matches(row, filter)) counts[filter]++;
		}
	}
	const direction = input.order === "oldest" ? 1 : -1;
	const compare = (
		a: { at: Date; key: string },
		b: { at: Date; key: string },
	) =>
		direction *
		(a.at.getTime() - b.at.getTime() ||
			(a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
	const filtered = rows
		.filter((row) => matches(row, input.filter))
		.sort(compare);
	const groups = new Map<
		string,
		{ key: string; label: string; count: number }
	>();
	for (const row of filtered) {
		const group = groupFor(row);
		const current = groups.get(group.key);
		groups.set(group.key, { ...group, count: (current?.count ?? 0) + 1 });
	}
	const cursor = input.cursor
		? { at: new Date(input.cursor.at), key: input.cursor.key }
		: null;
	const remaining = cursor
		? filtered.filter((row) => compare(row, cursor) > 0)
		: filtered;
	const page = remaining.slice(0, input.limit);
	const last = page.at(-1);
	return {
		page: page.map((row) => ({ ...row, groupKey: groupFor(row).key })),
		counts,
		total: filtered.length,
		groups: [...groups.values()],
		nextCursor:
			remaining.length > input.limit && last
				? { at: last.at.toISOString(), key: last.key, groupingAt }
				: null,
	};
}
