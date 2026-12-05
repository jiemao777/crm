import { expect, test } from "bun:test";
import type { GmailClient } from "../src/google/gmail.client";
import { gmailReadReceiptAttachments } from "../src/google/gmail-read-receipts";
import type { GmailPart } from "../src/google/mime";

const mimeType = "message/disposition-notification";
const content = Buffer.from(
	"Final-Recipient: rfc822; buyer@example.test\r\nDisposition: manual-action/MDN-sent-manually; displayed\r\n",
);
const remote: GmailPart = {
	mimeType,
	body: { attachmentId: "report", size: content.byteLength },
};

test("retrieves machine reports from the actual Gmail message and attachment identity", async () => {
	const calls: string[][] = [];
	const client: Pick<GmailClient, "getAttachment"> = {
		getAttachment: async (...args) => {
			calls.push(args);
			return {
				outcome: "ok",
				data: { data: content.toString("base64url"), size: content.byteLength },
			};
		},
	};
	const reports = await gmailReadReceiptAttachments(
		client,
		"fixture-token",
		"message",
		remote,
	);
	expect(calls).toEqual([["fixture-token", "message", "report"]]);
	expect(reports).toHaveLength(1);
	expect(reports[0]?.content).toEqual(content);
});

test("does not download ordinary or known oversized attachments and bounds ambiguous reports", async () => {
	let calls = 0;
	const client: Pick<GmailClient, "getAttachment"> = {
		getAttachment: async () => {
			calls += 1;
			return { outcome: "ok", data: { data: content.toString("base64url") } };
		},
	};
	expect(
		await gmailReadReceiptAttachments(client, "fixture-token", "message", {
			parts: [
				{ mimeType: "text/plain", body: { attachmentId: "ordinary" } },
				{ mimeType, body: { attachmentId: "oversized", size: 65_537 } },
			],
		}),
	).toEqual([]);
	expect(calls).toBe(0);
	expect(
		await gmailReadReceiptAttachments(client, "fixture-token", "message", {
			parts: [remote, remote, remote],
		}),
	).toHaveLength(2);
	expect(calls).toBe(2);
});

test("propagates unavailable and incomplete download failures before ingestion", async () => {
	for (const response of [
		{ outcome: "rate-limited" as const, reason: "fixture", retryAfterMs: 1000 },
		{ outcome: "ok" as const, data: {} },
		{
			outcome: "ok" as const,
			data: { data: content.toString("base64url"), size: 1 },
		},
	]) {
		const client: Pick<GmailClient, "getAttachment"> = {
			getAttachment: async () => response,
		};
		await expect(
			gmailReadReceiptAttachments(client, "fixture-token", "message", remote),
		).rejects.toThrow("cursor was not advanced");
	}
});
