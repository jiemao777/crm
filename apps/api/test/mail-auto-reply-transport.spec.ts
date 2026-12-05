import { expect, test } from "bun:test";
import { simpleParser } from "mailparser";
import {
	mailEnvelopeSender,
	mailSubmissionHeaders,
} from "../src/mail/mail-auto-reply-transport";
import { compileMail } from "../src/zoho/mail-mime";

test("automatic reply MIME carries loop suppression without requesting read receipts", async () => {
	const headers = mailSubmissionHeaders("owner@example.test", true, true);
	const compiled = await compileMail({
		from: "owner@example.test",
		to: "sender@example.test",
		subject: "Away",
		text: "Back soon",
		headers,
	});
	const parsed = await simpleParser(compiled.raw);
	expect(parsed.headers.get("auto-submitted")).toBe("auto-replied");
	expect(parsed.headers.get("x-auto-response-suppress")).toBe("All");
	expect(parsed.headers.has("disposition-notification-to")).toBe(false);
	expect(mailEnvelopeSender("owner@example.test", true)).toBe("");
	expect(parsed.from?.value[0]?.address).toBe("owner@example.test");
});

test("normal sending preserves envelope and read receipt behavior", () => {
	expect(mailEnvelopeSender("owner@example.test", false)).toBe(
		"owner@example.test",
	);
	expect(mailSubmissionHeaders("owner@example.test", true, false)).toEqual({
		"Disposition-Notification-To": "owner@example.test",
	});
	expect(mailSubmissionHeaders("owner@example.test", false, false)).toEqual({});
});
