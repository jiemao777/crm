import { expect, test } from "bun:test";
import { customerMailReplyTiming } from "../src/customer-mail-reply-task-timing";
import { mailPendingInstant, mailWallTime } from "../src/mail-pending";
import { isMailTimeZone } from "../src/mail-preferences";

test("mail display, reminder input and reply windows agree across time zones", () => {
	const receivedAt = new Date("2026-12-31T18:15:00Z");
	for (const [timeZone, date, time, weekday] of [
		["Asia/Kathmandu", "2027-01-01", "00:00", 5],
		["America/Los_Angeles", "2026-12-31", "10:15", 4],
		["Asia/Kathmandu", "2027-01-01", "00:00", 5],
	] as const) {
		expect(isMailTimeZone(timeZone)).toBe(true);
		expect(mailWallTime(receivedAt, timeZone)).toEqual({ date, time });
		expect(mailPendingInstant(date, time, timeZone)).toEqual(receivedAt);
		expect(
			customerMailReplyTiming({
				receivedAt,
				effectiveTime: {
					timeZone,
					weekdays: [weekday],
					start: time,
					end: time,
				},
				deadlineMinutes: 30,
				reminderMinutes: 5,
			}).eligible,
		).toBe(true);
	}
	expect(isMailTimeZone("invalid/zone")).toBe(false);
	expect(() => mailWallTime(receivedAt, "invalid/zone")).toThrow();
});
