import { expect, test } from "bun:test";
import { simpleParser } from "mailparser";
import { gmailReadReceiptParts } from "../src/google/mime";
import {
	correlateReadReceipt,
	parseReadReceiptReport,
	readReceiptRequestHeaders,
} from "../src/mail/mail-read-receipt";
import { compileMail } from "../src/zoho/mail-mime";

const mime = "message/disposition-notification";
const report =
	"Final-Recipient: rfc822; buyer@example.test\r\nOriginal-Message-ID: <attempt@crm.local>\r\nDisposition: manual-action/MDN-sent-manually; displayed\r\n";
const bytes = (value: string) => new TextEncoder().encode(value);

test("Gmail inline machine reports reach the same parser without relying on filenames", () => {
	const parts = gmailReadReceiptParts({
		mimeType: "multipart/report",
		parts: [
			{
				mimeType: "text/plain",
				body: { data: Buffer.from("displayed").toString("base64url") },
			},
			{
				mimeType: mime,
				body: { data: Buffer.from(report).toString("base64url") },
			},
		],
	});
	expect(parts).toHaveLength(1);
	const part = parts[0];
	if (!part) throw new Error("Expected report part");
	expect(parseReadReceiptReport(part.mimeType, part.content)?.disposition).toBe(
		"displayed",
	);
});

test("Gmail reports requiring attachment retrieval are not inferred from the human body", () => {
	expect(
		gmailReadReceiptParts({
			mimeType: "multipart/report",
			parts: [
				{
					mimeType: "text/plain",
					body: { data: Buffer.from(report).toString("base64url") },
				},
				{ mimeType: mime, body: { attachmentId: "remote-part" } },
			],
		}),
	).toEqual([]);
	expect(
		gmailReadReceiptParts({
			mimeType: mime,
			body: { data: Buffer.alloc(65537).toString("base64url") },
		}),
	).toEqual([]);
});

test("report correlation requires the requested attempt, receiving account and expected correspondent", () => {
	const parsed = parseReadReceiptReport(mime, bytes(report));
	if (!parsed) throw new Error("Valid report expected.");
	const context = {
		requested: true,
		originalMessageId: "<attempt@crm.local>",
		sendingAccountId: "account",
		receivingAccountId: "account",
		actualFrom: "sender@example.test",
		mailboxAddress: "sender@example.test",
		reportFrom: "buyer@example.test",
		recipients: ["buyer@example.test"],
	};
	expect(correlateReadReceipt(parsed, context)).toBe(true);
	for (const changed of [
		{ requested: false },
		{ originalMessageId: "other@crm.local" },
		{ receivingAccountId: "other" },
		{ sendingAccountId: null },
		{ mailboxAddress: "other@example.test" },
		{ reportFrom: "attacker@example.test" },
		{ recipients: ["other@example.test"] },
	])
		expect(correlateReadReceipt(parsed, { ...context, ...changed })).toBe(
			false,
		);
});

test("encoded MIME carries the actual alias receipt request independently of Bcc and pixels", async () => {
	const message = {
		from: "alias@example.test",
		to: "buyer@example.test",
		bcc: "hidden@example.test",
		subject: "Receipt test",
		text: "Plain message",
	};
	const enabled = await compileMail({
		...message,
		headers: readReceiptRequestHeaders(true, message.from),
	});
	const parsed = await simpleParser(enabled.raw);
	expect(parsed.headers.get("disposition-notification-to")).toMatchObject({
		value: [{ address: "alias@example.test" }],
	});
	expect(parsed.headers.has("bcc")).toBe(false);
	expect(enabled.raw.toString()).not.toContain("hidden@example.test");
	expect(enabled.raw.toString()).not.toContain("/api/mail-tracking/");
	const disabled = await compileMail({
		...message,
		headers: readReceiptRequestHeaders(false, message.from),
	});
	expect(
		(await simpleParser(disabled.raw)).headers.has(
			"disposition-notification-to",
		),
	).toBe(false);
});

test("read receipt requests use the frozen sender without introducing tracking", () => {
	expect(readReceiptRequestHeaders(false, "invalid")).toEqual({});
	expect(readReceiptRequestHeaders(true, "alias@example.test")).toEqual({
		"Disposition-Notification-To": "alias@example.test",
	});
	expect(() =>
		readReceiptRequestHeaders(
			true,
			"alias@example.test\r\nBcc: other@example.test",
		),
	).toThrow();
});

test("machine reports preserve distinct dispositions and folded fields", () => {
	const parsed = parseReadReceiptReport(mime, bytes(report));
	expect(parsed).toMatchObject({
		originalMessageId: "attempt@crm.local",
		finalRecipient: "buyer@example.test",
		disposition: "displayed",
		sending: "mdn-sent-manually",
	});
	for (const disposition of ["deleted", "processed", "dispatched"] as const)
		expect(
			parseReadReceiptReport(
				mime,
				bytes(report.replace("displayed", disposition)),
			)?.disposition,
		).toBe(disposition);
	expect(
		parseReadReceiptReport(
			`${mime}; charset=utf-8`,
			bytes(report.replace("manual-action/", "manual-action/\r\n ")),
		)?.action,
	).toBe("manual-action");
});

test("ordinary mail, duplicate fields, malformed reports and oversized parts are rejected", () => {
	expect(parseReadReceiptReport("text/plain", bytes(report))).toBeNull();
	for (const malformed of [
		`${report}Final-Recipient: rfc822; attacker@example.test\r\n`,
		report.replace("attempt@crm.local", "bad id"),
		report.replace("displayed", "failed"),
		report.replace("buyer@example.test", "not-an-email"),
		`${report}\u0000`,
		` ${report}`,
	])
		expect(parseReadReceiptReport(mime, bytes(malformed))).toBeNull();
	expect(parseReadReceiptReport(mime, new Uint8Array(65_537))).toBeNull();
	expect(parseReadReceiptReport(mime, new Uint8Array([0xff]))).toBeNull();
});
