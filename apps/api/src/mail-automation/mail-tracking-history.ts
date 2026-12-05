import { createHash } from "node:crypto";
import type { Prisma } from "@crm/db";
import type { z } from "zod";
import type { trackingListPageInput } from "./mail-tracking.contracts";

export const TRACKING_SCAN_LIMIT = 200;

export function trackingFilterKey(
	userId: string,
	input: z.infer<typeof trackingListPageInput>,
) {
	return createHash("sha256")
		.update(
			JSON.stringify([
				userId,
				input.opened,
				input.outcome,
				input.openedAfter ? new Date(input.openedAfter).toISOString() : null,
				input.openedBefore ? new Date(input.openedBefore).toISOString() : null,
			]),
		)
		.digest("hex");
}

export function trackingEventKey(userId: string, trackingId: string) {
	return createHash("sha256")
		.update(JSON.stringify(["events", userId, trackingId]))
		.digest("hex");
}

export function trackingHistoryCursor(
	row: { id: string },
	date: Date,
	key: string,
) {
	return `${date.toISOString()}|${row.id}|${key}`;
}

export function parseTrackingHistoryCursor(value: string, key: string) {
	const [stamp, id, expectedKey, extra] = value.split("|");
	if (
		!stamp ||
		!id ||
		id.length > 100 ||
		/\s/.test(id) ||
		extra !== undefined ||
		expectedKey !== key
	)
		return undefined;
	const date = new Date(stamp);
	if (!Number.isFinite(date.getTime()) || date.toISOString() !== stamp)
		return undefined;
	return { id, date };
}

export function trackingHistoryWhere(
	userId: string,
	input: z.infer<typeof trackingListPageInput>,
): Prisma.MailTrackingWhereInput {
	return {
		userId,
		...(input.outcome === "ALL" ? {} : { attempt: { outcome: input.outcome } }),
		...(input.opened === "UNOPENED"
			? { events: { none: {} } }
			: input.opened === "OPENED" || input.openedAfter || input.openedBefore
				? {
						events: {
							some: {
								openedAt: {
									...(input.openedAfter
										? { gte: new Date(input.openedAfter) }
										: {}),
									...(input.openedBefore
										? { lt: new Date(input.openedBefore) }
										: {}),
								},
							},
						},
					}
				: {}),
	};
}

export async function readableTrackingPage<Row, Item>(
	rows: Row[],
	limit: number,
	read: (row: Row) => Promise<Item | null>,
) {
	const items: Item[] = [];
	let index = 0;
	for (const row of rows.slice(0, TRACKING_SCAN_LIMIT)) {
		if (items.length >= limit) break;
		const item = await read(row);
		if (item) items.push(item);
		index++;
	}
	return {
		items,
		continuation: index < rows.length ? rows[index - 1] : undefined,
	};
}
