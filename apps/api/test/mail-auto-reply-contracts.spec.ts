import { expect, test } from "bun:test";
import { saveMailAutoReplyInput } from "../src/mail-settings/mail-auto-reply.contracts";

const valid = {
	mailboxAccountId: "fixture-account",
	expectedVersion: null,
	enabled: true,
	subject: "Out of office",
	body: "I will reply when I return.",
};

test("auto reply rejects header line breaks before whitespace normalization", () => {
	for (const subject of [
		"\r\nOut of office",
		"Out of office\n",
		"Subject\rInjected: x",
		"\0Subject",
	])
		expect(
			saveMailAutoReplyInput.safeParse({ ...valid, subject }).success,
		).toBe(false);
	expect(
		saveMailAutoReplyInput.parse({ ...valid, subject: "  Out of office  " })
			.subject,
	).toBe("Out of office");
});

test("enabling requires content while disabling permits clearing it", () => {
	for (const change of [
		{ subject: " " },
		{ body: "\n\t " },
		{ body: "bad\0body" },
	])
		expect(
			saveMailAutoReplyInput.safeParse({ ...valid, ...change }).success,
		).toBe(false);
	expect(
		saveMailAutoReplyInput.safeParse({
			...valid,
			enabled: false,
			subject: "",
			body: "",
		}).success,
	).toBe(true);
	expect(
		saveMailAutoReplyInput.safeParse({ ...valid, body: "Line one\nLine two" })
			.success,
	).toBe(true);
});

test("auto reply validates account scope, bounded content and version contract", () => {
	for (const change of [
		{ mailboxAccountId: " " },
		{ expectedVersion: 0 },
		{ expectedVersion: 1.5 },
		{ subject: "x".repeat(256) },
		{ body: "x".repeat(10001) },
		{ userId: "other-user" },
	])
		expect(
			saveMailAutoReplyInput.safeParse({ ...valid, ...change }).success,
		).toBe(false);
	expect(
		saveMailAutoReplyInput.safeParse({ ...valid, expectedVersion: 1 }).success,
	).toBe(true);
});
