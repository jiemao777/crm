import { describe, expect, it } from "bun:test";
import {
	currentTrackingEvents,
	currentTrackingList,
	defaultTrackingFilters,
	trackingFilterInput,
	trackingQueryKey,
	trackingReadDenied,
} from "../app/(app)/[slug]/mail/mail-tracking-state";

const ready = { isError: false, isFetching: false, isFetchedAfterMount: true };
const listState = {
	...ready,
	open: true,
	userId: "member-a",
	canRead: true,
	valid: true,
};
const list = { items: [{ id: "private-record" }], nextCursor: "opaque-cursor" };
const detail = {
	id: "private-record",
	events: { items: [{ id: "private-event" }], nextCursor: "opaque-event" },
};

describe("tracking filters and current source boundaries", () => {
	it("preserves defaults and sends inclusive calendar days as an exclusive UTC end", () => {
		expect(trackingFilterInput(defaultTrackingFilters)).toEqual({
			opened: "ALL",
			outcome: "ALL",
		});
		expect(
			trackingFilterInput({
				...defaultTrackingFilters,
				opened: "OPENED",
				outcome: "PARTIAL",
				from: "2026-10-08",
				to: "2026-10-08",
			}),
		).toEqual({
			opened: "OPENED",
			outcome: "PARTIAL",
			openedAfter: "2026-10-08T00:00:00.000Z",
			openedBefore: "2026-10-09T00:00:00.000Z",
		});
		expect(
			trackingFilterInput({ ...defaultTrackingFilters, to: "2024-02-29" })
				?.openedBefore,
		).toBe("2024-03-01T00:00:00.000Z");
	});
	it("rejects invalid dates, inverted ranges and unopened date combinations", () => {
		for (const change of [
			{ from: "2026-02-30" },
			{ to: "invalid" },
			{ from: "2026-10-09", to: "2026-10-08" },
			{ to: "9999-12-31" },
		])
			expect(
				trackingFilterInput({ ...defaultTrackingFilters, ...change }),
			).toBeUndefined();
		expect(
			trackingFilterInput({
				...defaultTrackingFilters,
				opened: "UNOPENED",
				from: "2026-10-08",
			}),
		).toBeUndefined();
		expect(
			trackingFilterInput({ ...defaultTrackingFilters, opened: "UNOPENED" }),
		).toEqual({ opened: "UNOPENED", outcome: "ALL" });
	});
	it("keeps opaque continuation for empty visible pages", () => {
		const empty = { items: [], nextCursor: "scan-budget-continuation" };
		expect(currentTrackingList(listState, empty)).toBe(empty);
		expect(currentTrackingList({ ...listState, isFetching: true }, list)).toBe(
			list,
		);
	});
	it("hides private lists when access, identity, freshness or query success is missing", () => {
		for (const change of [
			{ open: false },
			{ userId: "" },
			{ canRead: false },
			{ valid: false },
			{ isError: true },
			{ isFetchedAfterMount: false },
		])
			expect(
				currentTrackingList({ ...listState, ...change }, list),
			).toBeUndefined();
		expect(currentTrackingList(listState, undefined)).toBeUndefined();
	});
	it("requires a fresh current detail matching the selected record", () => {
		expect(currentTrackingEvents(ready, detail, "private-record")).toBe(detail);
		for (const state of [
			{ ...ready, isFetching: true },
			{ ...ready, isError: true },
			{ ...ready, isFetchedAfterMount: false },
		])
			expect(
				currentTrackingEvents(state, detail, "private-record"),
			).toBeUndefined();
		expect(
			currentTrackingEvents(ready, detail, "another-record"),
		).toBeUndefined();
		expect(currentTrackingEvents(ready, detail, undefined)).toBeUndefined();
	});
	it("binds cache identity and page generation without altering tRPC input", () => {
		const input = { cursor: "opaque-cursor", opened: "OPENED" };
		const key = trackingQueryKey(
			[["mailAutomation", "trackingListPage"], { input, type: "query" }],
			"member-a",
			1,
		);
		expect(key).toHaveLength(2);
		expect(key[1].input).toEqual(input);
		expect(key[1].type).toBe("query");
		expect(key[1].trackingViewerId).toBe("member-a");
		expect(trackingQueryKey(key, "member-b", 1)).not.toEqual(key);
		expect(trackingQueryKey(key, "member-a", 2)).not.toEqual(key);
	});
	it("masks all sources for authorization rejection or a concealed missing record", () => {
		for (const error of [
			{ data: { code: "FORBIDDEN" } },
			{ data: { code: "UNAUTHORIZED" } },
			{ data: { code: "NOT_FOUND" } },
			{ status: 401 },
			{ status: 403 },
			{ status: 404 },
		])
			expect(trackingReadDenied(error)).toBe(true);
		for (const error of [
			undefined,
			{ data: { code: "BAD_REQUEST" } },
			{ data: { code: "INTERNAL_SERVER_ERROR" } },
			{ status: 500 },
		])
			expect(trackingReadDenied(error)).toBe(false);
	});
});
