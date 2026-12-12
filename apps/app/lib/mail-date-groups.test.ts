import { expect, test } from "bun:test";
import { mailDateGroup, mailDateGroups } from "./mail-date-groups";
import {
	mailCalendarDay,
	mailDayStart,
	shiftMailCalendarDay,
} from "./mail-time-zone";

const shanghai = "Asia/Shanghai";
const now = new Date("2026-10-13T10:00:00.000Z");

test("Traditional headings retain chosen mailbox timezone and grouping identity", () => {
	const values = [new Date("2026-10-13T01:00:00.000Z")];
	const traditional = mailDateGroups(values, now, "zh-Hant", shanghai);
	const simplified = mailDateGroups(values, now, "zh", shanghai);
	expect(traditional[0]?.heading).toBe("今天 (1 個會話)");
	expect(traditional[0]?.key).toBe(simplified[0]?.key);
	expect(
		mailDateGroups(values, now, "zh-Hant", "America/Los_Angeles")[0]?.heading,
	).toBe("昨天 (1 個會話)");
	expect(values[0]?.toISOString()).toBe("2026-10-13T01:00:00.000Z");
});

test("mail dates group into today, yesterday, this month and calendar months", () => {
	const label = (value: string, language: "zh" | "en" = "zh") =>
		mailDateGroup(new Date(value), now, language, shanghai).label;
	expect(label("2026-10-12T16:01:00.000Z")).toBe("今天");
	expect(label("2026-10-12T15:59:00.000Z")).toBe("昨天");
	expect(label("2026-10-11T15:59:00.000Z")).toBe("本月");
	expect(label("2026-09-30T16:30:00.000Z")).toBe("本月");
	expect(label("2026-09-30T15:30:00.000Z")).toBe("2026年09月");
	expect(label("2026-07-20T00:00:00.000Z")).toBe("2026年07月");
	expect(label("2025-12-31T12:00:00.000Z")).toBe("2025年12月");
	expect(label("2026-07-20T00:00:00.000Z", "en")).toBe("July 2026");
	expect(label("2026-10-02T00:00:00.000Z", "en")).toBe("This month");
	const first = new Date("2026-11-01T01:00:00.000Z");
	expect(
		mailDateGroup(new Date("2026-10-31T14:00:00.000Z"), first, "zh", shanghai)
			.label,
	).toBe("昨天");
	expect(
		mailDateGroup(new Date("2026-10-30T14:00:00.000Z"), first, "zh", shanghai)
			.label,
	).toBe("2026年10月");
});

test("the same instant groups by the chosen time zone, not the browser", () => {
	const value = new Date("2026-10-13T01:00:00.000Z");
	expect(mailDateGroup(value, now, "zh", shanghai).label).toBe("今天");
	expect(mailDateGroup(value, now, "zh", "America/Los_Angeles").label).toBe(
		"昨天",
	);
	expect(mailCalendarDay(value, "America/Los_Angeles").key).toBe("2026-10-12");
	expect(mailCalendarDay(value, shanghai).key).toBe("2026-10-13");
});

test("day starts follow the time zone including daylight saving changes", () => {
	expect(mailDayStart("2026-10-13", shanghai).toISOString()).toBe(
		"2026-10-12T16:00:00.000Z",
	);
	expect(mailDayStart("2026-03-08", "America/Los_Angeles").toISOString()).toBe(
		"2026-03-08T08:00:00.000Z",
	);
	expect(mailDayStart("2026-03-09", "America/Los_Angeles").toISOString()).toBe(
		"2026-03-09T07:00:00.000Z",
	);
	expect(mailDayStart("2026-11-01", "America/Los_Angeles").toISOString()).toBe(
		"2026-11-01T07:00:00.000Z",
	);
	expect(mailDayStart("2026-10-13", "UTC").toISOString()).toBe(
		"2026-10-13T00:00:00.000Z",
	);
	expect(shiftMailCalendarDay("2026-12-31", 1)).toBe("2027-01-01");
	expect(shiftMailCalendarDay("2026-03-01", -1)).toBe("2026-02-28");
});

test("group headings count the listed conversations once per group", () => {
	const groups = mailDateGroups(
		[
			"2026-10-13T09:00:00.000Z",
			"2026-10-13T08:00:00.000Z",
			"2026-10-12T08:00:00.000Z",
			"2026-10-03T08:00:00.000Z",
			"2026-10-02T08:00:00.000Z",
			"2026-07-04T08:00:00.000Z",
		].map((value) => new Date(value)),
		now,
		"zh",
		shanghai,
	);
	expect(
		groups.filter((group) => group.first).map((group) => group.heading),
	).toEqual([
		"今天 (2 个会话)",
		"昨天 (1 个会话)",
		"本月 (2 个会话)",
		"2026年07月 (1 个会话)",
	]);
	expect(
		mailDateGroups(
			[new Date("2026-07-04T08:00:00.000Z")],
			now,
			"en",
			shanghai,
		)[0]?.heading,
	).toBe("July 2026 (1 conversation)");
});

test("day bounds start at the first available instant when midnight is skipped or repeated", () => {
	for (const [day, zone, instant] of [
		["2018-11-04", "America/Sao_Paulo", "2018-11-04T03:00:00.000Z"],
		["2026-09-06", "America/Santiago", "2026-09-06T04:00:00.000Z"],
		["2026-11-01", "America/Havana", "2026-11-01T04:00:00.000Z"],
		["2026-04-05", "Australia/Lord_Howe", "2026-04-04T13:00:00.000Z"],
	] as const) {
		const start = mailDayStart(day, zone);
		expect(start.toISOString()).toBe(instant);
		expect(mailCalendarDay(start, zone).key).toBe(day);
		expect(mailCalendarDay(new Date(+start - 1), zone).key).toBe(
			shiftMailCalendarDay(day, -1),
		);
	}
});

test("pinned threads can split the same calendar month into multiple runs", () => {
	const groups = mailDateGroups(
		["2026-07-04", "2026-10-13", "2026-07-03", "2026-07-02"].map(
			(day) => new Date(day),
		),
		now,
		"en",
		shanghai,
	);
	expect(groups.map(({ first }) => first)).toEqual([true, true, true, false]);
	expect(groups.map(({ heading }) => heading)).toEqual([
		"July 2026 (3 conversations)",
		"Today (1 conversation)",
		"July 2026 (3 conversations)",
		"July 2026 (3 conversations)",
	]);
});
