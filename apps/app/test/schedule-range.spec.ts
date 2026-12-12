import { expect, test } from "bun:test";
import { scheduleRangeLabel } from "../lib/schedule-range";

const now = new Date("2026-10-18T12:00:00.000Z");
const zh = { locale: "zh-CN", language: "zh" as const, now, timeZone: "UTC" };
const en = { locale: "en-US", language: "en" as const, now, timeZone: "UTC" };

test("a same-day appointment shows one date and both times", () => {
	const label = scheduleRangeLabel(
		{
			startsAt: "2026-10-20T06:00:00.000Z",
			endsAt: "2026-10-20T07:30:00.000Z",
			isAllDay: false,
		},
		zh,
	);
	expect(label).toContain("10月");
	expect(label).toContain("–");
	expect(label.split("10月")).toHaveLength(2);
	expect(label).not.toContain("2026");
});

test("an all-day appointment keeps one calendar day and is labelled all day", () => {
	const label = scheduleRangeLabel(
		{
			startsAt: "2026-10-20T00:00:00.000Z",
			endsAt: "2026-10-21T00:00:00.000Z",
			isAllDay: true,
		},
		en,
	);
	expect(label).toContain("All day");
	expect(label.split("Oct")).toHaveLength(2);
});

test("a multi-day all-day event shows both ends without repeating the year", () => {
	const label = scheduleRangeLabel(
		{
			startsAt: "2026-10-20T00:00:00.000Z",
			endsAt: "2026-10-23T00:00:00.000Z",
			isAllDay: true,
		},
		zh,
	);
	expect(label).toContain("20");
	expect(label).toContain("22");
	expect(label).toContain("–");
	expect(label).toContain("全天");
});

test("another year is spelled out so old schedules stay unambiguous", () => {
	const label = scheduleRangeLabel(
		{
			startsAt: "2025-12-31T10:00:00.000Z",
			endsAt: "2025-12-31T11:00:00.000Z",
			isAllDay: false,
		},
		en,
	);
	expect(label).toContain("2025");
});

test("a timed event crossing midnight shows both dates", () => {
	const label = scheduleRangeLabel(
		{
			startsAt: "2026-10-20T22:00:00.000Z",
			endsAt: "2026-10-21T01:00:00.000Z",
			isAllDay: false,
		},
		en,
	);
	expect(label).toContain("Oct 20");
	expect(label).toContain("Oct 21");
});

test("a schedule entering a new year spells out both years in the chosen zone", () => {
	const meeting = {
		startsAt: "2026-12-31T15:30:00.000Z",
		endsAt: "2026-12-31T16:30:00.000Z",
		isAllDay: false,
	};
	const label = scheduleRangeLabel(meeting, {
		...zh,
		timeZone: "Asia/Shanghai",
	});
	expect(label).toContain("2026年12月31日");
	expect(label).toContain("2027年1月1日");
	expect(scheduleRangeLabel(meeting, zh)).not.toContain("2027");
});

test("an all-day schedule uses the last included day for the year boundary", () => {
	const meeting = {
		startsAt: "2026-12-31T00:00:00.000Z",
		endsAt: "2027-01-01T00:00:00.000Z",
		isAllDay: true,
	};
	expect(scheduleRangeLabel(meeting, en)).not.toContain("2027");
	expect(
		scheduleRangeLabel({ ...meeting, endsAt: "2027-01-02T00:00:00.000Z" }, en),
	).toContain("2027");
});
