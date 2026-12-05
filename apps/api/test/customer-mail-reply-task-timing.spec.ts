import { expect, test } from "bun:test";
import { customerMailReplyTiming } from "@crm/db/customer-mail-reply-task-timing";

const schedule = {
	timeZone: "Asia/Shanghai",
	weekdays: [1],
	start: "09:00",
	end: "18:00",
};
const timing = (at: string | null, effectiveTime: unknown = schedule) =>
	customerMailReplyTiming({
		receivedAt: at === null ? null : new Date(at),
		effectiveTime,
		deadlineMinutes: 720,
		reminderMinutes: 30,
	});

test("uses configured local weekday and minute boundaries rather than machine time", () => {
	expect(timing("2026-10-12T00:59:59Z").eligible).toBe(false);
	expect(timing("2026-10-12T01:00:00Z").eligible).toBe(true);
	expect(timing("2026-10-12T10:00:59Z").eligible).toBe(true);
	expect(timing("2026-10-12T10:01:00Z").eligible).toBe(false);
	expect(timing("2026-10-13T01:00:00Z").eligible).toBe(false);
	const result = timing("2026-10-12T01:00:00Z");
	if (!result.eligible) throw Error("Expected effective receipt");
	expect(result.dueAt.toISOString()).toBe("2026-10-12T13:00:00.000Z");
	expect(result.reminderAt.toISOString()).toBe("2026-10-12T12:30:00.000Z");
});

test("overnight window belongs to its starting weekday including Sunday rollover", () => {
	const overnight = {
		...schedule,
		weekdays: [7],
		start: "22:00",
		end: "02:00",
	};
	expect(timing("2026-10-11T14:00:00Z", overnight).eligible).toBe(true);
	expect(timing("2026-10-11T17:00:00Z", overnight).eligible).toBe(true);
	expect(timing("2026-10-11T18:01:00Z", overnight).eligible).toBe(false);
	expect(timing("2026-10-12T14:00:00Z", overnight).eligible).toBe(false);
});

test("unknown or invalid receipt and malformed persisted schedules cannot create timing", () => {
	expect(timing(null)).toEqual({
		eligible: false,
		reason: "RECEIVED_TIME_UNKNOWN",
	});
	expect(timing("invalid").eligible).toBe(false);
	expect(
		timing("2026-10-12T01:00:00Z", { ...schedule, timeZone: "invalid" }),
	).toEqual({ eligible: false, reason: "TIMING_INVALID" });
	expect(timing("2026-10-12T01:00:00Z", null).eligible).toBe(false);
});

test("daylight saving repeated wall times retain distinct actual deadlines", () => {
	const effectiveTime = {
		timeZone: "America/New_York",
		weekdays: [7],
		start: "01:00",
		end: "02:00",
	};
	const first = timing("2026-11-01T05:30:00Z", effectiveTime);
	const second = timing("2026-11-01T06:30:00Z", effectiveTime);
	expect(first.eligible).toBe(true);
	expect(second.eligible).toBe(true);
	if (!first.eligible || !second.eligible)
		throw Error("Expected repeated wall-time receipts");
	expect(first.dueAt.toISOString()).toBe("2026-11-01T17:30:00.000Z");
	expect(second.dueAt.toISOString()).toBe("2026-11-01T18:30:00.000Z");
});
