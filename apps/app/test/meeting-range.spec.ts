import { describe, expect, test } from "bun:test";
import { translate } from "@/lib/i18n-core";
import { allDayLocalDate, formatMeetingRange } from "@/lib/meeting-range";

process.env.TZ = "America/Los_Angeles";

describe("formatMeetingRange", () => {
	test("keeps an all-day event on its calendar date west of UTC", () => {
		expect(new Date("2026-10-14T00:00:00.000Z").getDate()).toBe(13);
		expect(
			formatMeetingRange(
				"2026-10-14T00:00:00.000Z",
				"2026-10-15T00:00:00.000Z",
				true,
				"en-US",
				translate("en", "timeline.allDay"),
			),
		).toBe("Oct 14 · All day");
	});

	test("shows the last day of a multi-day all-day event, not the exclusive end", () => {
		expect(
			formatMeetingRange(
				"2026-10-14T00:00:00.000Z",
				"2026-10-17T00:00:00.000Z",
				true,
				"en-US",
				"All day",
			),
		).toBe("Oct 14 – Oct 16 · All day");
	});

	test("labels all-day events in each language", () => {
		const zh = formatMeetingRange(
			"2026-10-14T00:00:00.000Z",
			"2026-10-15T00:00:00.000Z",
			true,
			"zh-CN",
			translate("zh", "timeline.allDay"),
		);
		const hant = formatMeetingRange(
			"2026-10-14T00:00:00.000Z",
			"2026-10-15T00:00:00.000Z",
			true,
			"zh-TW",
			translate("zh-Hant", "timeline.allDay"),
		);
		expect(zh).toBe("10月14日 · 全天");
		expect(hant).toBe("10月14日 · 全天");
		expect(translate("zh-Hant", "timeline.joinCall")).toBe("加入會議");
	});

	test("formats timed meetings in the reader's time zone, across midnight", () => {
		expect(
			formatMeetingRange(
				"2026-10-15T06:30:00.000Z",
				"2026-10-15T08:00:00.000Z",
				false,
				"en-US",
				"All day",
			),
		).toBe("Oct 14, 11:30 PM – Oct 15, 1:00 AM");
		expect(
			formatMeetingRange(
				"2026-10-14T16:00:00.000Z",
				"2026-10-14T17:00:00.000Z",
				false,
				"en-US",
				"All day",
			),
		).toBe("Oct 14, 9:00 AM – 10:00 AM");
	});

	test("groups an all-day event under its own calendar date west of UTC", () => {
		const day = allDayLocalDate("2026-10-20T00:00:00.000Z");
		expect([day.getFullYear(), day.getMonth() + 1, day.getDate()]).toEqual([
			2026, 10, 20,
		]);
		expect(new Date("2026-10-20T00:00:00.000Z").getDate()).toBe(19);
	});
});
