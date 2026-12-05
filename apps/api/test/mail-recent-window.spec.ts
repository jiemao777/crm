import { expect, test } from "bun:test";
import { recentMailSince } from "../src/mail/mail-recent-window";

test("recent mail windows start at local midnight of the earliest included day", () => {
	const now = new Date("2026-10-13T02:42:00.000Z");
	expect(recentMailSince(7, "Asia/Shanghai", now).toISOString()).toBe(
		"2026-10-06T16:00:00.000Z",
	);
	expect(recentMailSince(1, "Asia/Shanghai", now).toISOString()).toBe(
		"2026-10-12T16:00:00.000Z",
	);
	expect(recentMailSince(7, "UTC", now).toISOString()).toBe(
		"2026-10-07T00:00:00.000Z",
	);
	expect(recentMailSince(7, "America/Los_Angeles", now).toISOString()).toBe(
		"2026-10-06T07:00:00.000Z",
	);
	expect(
		recentMailSince(
			2,
			"America/Los_Angeles",
			new Date("2026-11-02T12:00:00.000Z"),
		).toISOString(),
	).toBe("2026-11-01T07:00:00.000Z");
	expect(
		recentMailSince(
			1,
			"America/Los_Angeles",
			new Date("2026-11-02T12:00:00.000Z"),
		).toISOString(),
	).toBe("2026-11-02T08:00:00.000Z");
	expect(recentMailSince(7, undefined, now).toISOString()).toBe(
		"2026-10-07T00:00:00.000Z",
	);
});
