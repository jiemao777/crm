import { expect, test } from "bun:test";
import { customerLocalTime } from "../src/lib/customer-local-time";

test("customer local time respects IANA offsets and half-hour zones", () => {
	const now = new Date("2026-10-21T20:41:00Z");
	expect(customerLocalTime("Etc/GMT-3", now)).toBe("23:41 UTC+3");
	expect(customerLocalTime("Asia/Kolkata", now)).toBe("02:11 UTC+5:30");
	expect(customerLocalTime("America/Sao_Paulo", now)).toBe("17:41 UTC-3");
	expect(customerLocalTime("Etc/UTC", now)).toBe("20:41 UTC+0");
	expect(
		customerLocalTime("America/New_York", new Date("2026-01-01T20:41:00Z")),
	).toBe("15:41 UTC-5");
	expect(customerLocalTime("America/New_York", now)).toBe("16:41 UTC-4");
});

test("missing and invalid time zones leave the cell empty", () => {
	expect(customerLocalTime(null)).toBeNull();
	expect(customerLocalTime("142")).toBeNull();
});
