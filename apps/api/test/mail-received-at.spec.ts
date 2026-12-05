import { expect, test } from "bun:test";
import { gmailReceivedAt, mailReceivedAt } from "../src/mail/mail-received-at";

test("provider receipt dates stay distinct from local observation or sender Date", () => {
	const at = new Date("2026-10-01T02:03:04.000Z");
	expect(gmailReceivedAt(String(at.getTime()))?.toISOString()).toBe(
		at.toISOString(),
	);
	expect(mailReceivedAt(at)?.toISOString()).toBe(at.toISOString());
	expect(mailReceivedAt(at)).not.toBe(at);
	for (const value of [
		null,
		undefined,
		"",
		"invalid",
		"123.5",
		"-1",
		"9007199254740992",
		"8640000000000001",
	])
		expect(gmailReceivedAt(value)).toBeNull();
	expect(mailReceivedAt(new Date("invalid"))).toBeNull();
	expect(mailReceivedAt(undefined)).toBeNull();
});
