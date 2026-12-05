import { expect, test } from "bun:test";
import {
	mailPendingInstant,
	mailPendingPresets,
	mailWallTime,
} from "@crm/db/mail-pending";

test("Friday shortcuts match the original and disable elapsed choices", () => {
	const values = mailPendingPresets(
		new Date("2026-10-23T07:00:00Z"),
		"Asia/Shanghai",
	);
	expect(values.map((row) => [row.at.toISOString(), row.disabled])).toEqual([
		["2026-10-23T08:00:00.000Z", false],
		["2026-10-24T00:00:00.000Z", false],
		["2026-10-23T00:00:00.000Z", true],
		["2026-10-24T00:00:00.000Z", false],
		["2026-10-26T00:00:00.000Z", false],
	]);
});

test("calendar shortcuts cross DST using wall time rather than 24-hour offsets", () => {
	const values = mailPendingPresets(
		new Date("2026-03-07T20:00:00Z"),
		"America/Los_Angeles",
	);
	expect(values[1]?.at.toISOString()).toBe("2026-03-08T15:00:00.000Z");
	if (!values[1]) throw Error("Missing tomorrow preset");
	expect(mailWallTime(values[1].at, "America/Los_Angeles").time).toBe("08:00");
	expect(() =>
		mailPendingInstant("2026-03-08", "02:30", "America/Los_Angeles"),
	).toThrow();
	expect(() =>
		mailPendingInstant("2026-02-31", "08:00", "Asia/Shanghai"),
	).toThrow();
});
