import { expect, test } from "bun:test";
import { autoReplyRecipient } from "../src/mail-settings/mail-auto-reply-eligibility";

const incoming = {
	direction: "INBOUND",
	autoResponse: false,
	returnPath: "<sender@example.test>",
	recipients: [{ email: "owner@example.test", kind: "to" }],
	deletedAt: null,
};

test("auto reply uses only the explicit reverse path and requires visible recipient addressing", () => {
	expect(autoReplyRecipient(incoming, "owner@example.test")).toBe(
		"sender@example.test",
	);
	expect(
		autoReplyRecipient(
			{
				...incoming,
				recipients: [{ email: "alias@example.test", kind: "cc" }],
			},
			"owner@example.test",
			["alias@example.test"],
		),
	).toBe("sender@example.test");
	for (const recipients of [
		null,
		[],
		[{ email: "owner@example.test", kind: "bcc" }],
		[{ email: "other@example.test", kind: "to" }],
	])
		expect(
			autoReplyRecipient({ ...incoming, recipients }, "owner@example.test"),
		).toBeNull();
});

test("auto reply suppresses loops, missing reverse paths and malformed destinations", () => {
	for (const change of [
		{ direction: "OUTBOUND" },
		{ autoResponse: true },
		{ deletedAt: new Date() },
		{ returnPath: null },
		{ returnPath: "<>" },
		{ returnPath: "sender@example.test" },
		{ returnPath: "<owner@example.test>" },
		{ returnPath: "<alias@example.test>" },
		{ returnPath: "<a@example.test>,<b@example.test>" },
		{ returnPath: "<sender@example.test>\r\nBcc: injected@example.test" },
	])
		expect(
			autoReplyRecipient({ ...incoming, ...change }, "owner@example.test", [
				"alias@example.test",
			]),
		).toBeNull();
});
