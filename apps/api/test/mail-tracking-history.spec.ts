import { describe, expect, it } from "bun:test";
import {
	trackingDetailPageInput,
	trackingListPageInput,
} from "../src/mail-automation/mail-tracking.contracts";
import {
	parseTrackingHistoryCursor,
	readableTrackingPage,
	TRACKING_SCAN_LIMIT,
	trackingEventKey,
	trackingFilterKey,
	trackingHistoryCursor,
} from "../src/mail-automation/mail-tracking-history";

describe("tracking history boundaries", () => {
	it("defaults to twenty records and accepts only existing SMTP outcomes", () => {
		expect(trackingListPageInput.parse({})).toEqual({
			limit: 20,
			opened: "ALL",
			outcome: "ALL",
		});
		for (const outcome of [
			"SUBMITTING",
			"ACCEPTED",
			"REJECTED",
			"PARTIAL",
			"UNKNOWN",
			"RELEASED",
		])
			expect(trackingListPageInput.safeParse({ outcome }).success).toBe(true);
		for (const value of [
			{ outcome: "SUCCESS" },
			{ opened: "READ" },
			{ limit: 0 },
			{ limit: 101 },
			{ cursor: "x".repeat(401) },
		])
			expect(trackingListPageInput.safeParse(value).success).toBe(false);
		expect(trackingDetailPageInput.parse({ trackingId: "record" }).limit).toBe(
			20,
		);
		expect(
			trackingDetailPageInput.safeParse({ trackingId: "record", limit: 101 })
				.success,
		).toBe(false);
	});
	it("rejects non-UTC dates, invalid ranges and unopened records with date filters", () => {
		for (const value of [
			{ openedAfter: "2026-10-08" },
			{ openedAfter: "2026-10-08T04:00:00+08:00" },
			{ openedAfter: "2026-02-30T04:00:00Z" },
			{ opened: "UNOPENED", openedAfter: "2026-10-08T04:00:00Z" },
			{ opened: "UNOPENED", openedBefore: "2026-10-08T05:00:00Z" },
			{
				openedAfter: "2026-10-08T04:00:00Z",
				openedBefore: "2026-10-08T04:00:00Z",
			},
			{
				openedAfter: "2026-10-08T05:00:00Z",
				openedBefore: "2026-10-08T04:00:00Z",
			},
		])
			expect(trackingListPageInput.safeParse(value).success).toBe(false);
		expect(
			trackingListPageInput.safeParse({
				openedAfter: "2026-10-08T04:00:00Z",
				openedBefore: "2026-10-08T05:00:00Z",
			}).success,
		).toBe(true);
	});
	it("binds continuation to viewer and normalized filters while allowing a different page size", () => {
		const input = trackingListPageInput.parse({
			openedAfter: "2026-10-08T04:00:00Z",
		});
		const key = trackingFilterKey("actor", input);
		const canonical = trackingListPageInput.parse({
			openedAfter: "2026-10-08T04:00:00.000Z",
			limit: 100,
			cursor: "previous",
		});
		expect(trackingFilterKey("actor", canonical)).toBe(key);
		const date = new Date("2026-10-08T04:00:00.123Z");
		const cursor = trackingHistoryCursor({ id: "owned-record" }, date, key);
		expect(parseTrackingHistoryCursor(cursor, key)).toEqual({
			id: "owned-record",
			date,
		});
		for (const changed of [
			trackingFilterKey("other", input),
			trackingFilterKey("actor", { ...input, opened: "OPENED" }),
			trackingFilterKey("actor", { ...input, outcome: "ACCEPTED" }),
			trackingFilterKey("actor", {
				...input,
				openedBefore: "2026-10-08T05:00:00Z",
			}),
			trackingEventKey("actor", "owned-record"),
		])
			expect(parseTrackingHistoryCursor(cursor, changed)).toBeUndefined();
		for (const malformed of [
			cursor.replace(".123Z", "Z"),
			`${cursor}|extra`,
			cursor.replace("owned-record", " "),
			cursor.replace("owned-record", "x".repeat(101)),
			"invalid",
		])
			expect(parseTrackingHistoryCursor(malformed, key)).toBeUndefined();
	});
	it("keeps an empty scan-budget page resumable so older readable records remain reachable", async () => {
		const rows = Array.from({ length: TRACKING_SCAN_LIMIT + 1 }, (_, id) => id);
		let reads = 0;
		const first = await readableTrackingPage(rows, 20, async (id) => {
			reads++;
			return id < TRACKING_SCAN_LIMIT ? null : { id };
		});
		expect(first.items).toEqual([]);
		expect(reads).toBe(TRACKING_SCAN_LIMIT);
		expect(first.continuation).toBe(TRACKING_SCAN_LIMIT - 1);
		const second = await readableTrackingPage(
			rows.filter((id) => id > (first.continuation ?? -1)),
			20,
			async (id) => ({ id }),
		);
		expect(second.items).toEqual([{ id: TRACKING_SCAN_LIMIT }]);
		expect(second.continuation).toBeUndefined();
	});
	it("stops at the displayed page boundary without skipping lookahead or denied rows", async () => {
		const first = await readableTrackingPage(
			[0, 1, 2, 3, 4, 5],
			2,
			async (id) => (id % 2 ? { id } : null),
		);
		expect(first.items).toEqual([{ id: 1 }, { id: 3 }]);
		expect(first.continuation).toBe(3);
		const second = await readableTrackingPage([4, 5], 2, async (id) =>
			id % 2 ? { id } : null,
		);
		expect(second.items).toEqual([{ id: 5 }]);
		expect(second.continuation).toBeUndefined();
	});
});
