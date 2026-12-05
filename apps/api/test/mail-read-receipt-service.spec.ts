import { expect, it } from "bun:test";
import { type Db, EmailDirection, type Prisma } from "@crm/db";
import type { NormalizedMailMessage } from "../src/mail/mail-ingestion.service";
import { MailReadReceiptService } from "../src/mail/mail-read-receipt.service";

const config = { source: "zoho", userId: "owner", mailboxAccountId: "account" };
function fixture(
	options: {
		requested?: boolean;
		accepted?: string[];
		snapshotAccount?: string;
		stored?: boolean;
		disabled?: boolean;
		failWrite?: boolean;
	} = {},
) {
	const rows = new Map<string, Prisma.MailReadReceiptCreateManyInput>();
	const database = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({
				disabledAt: options.disabled ? new Date() : null,
			}),
		},
		mailboxAccount: {
			findFirst: async () => ({
				id: "account",
				email: "sender@example.test",
				aliases: [],
			}),
		},
		emailMessage: {
			findFirst: async () =>
				options.stored === false ? null : { id: "notification" },
		},
		emailSendAttempt: {
			findFirst: async () => ({
				id: "attempt",
				messageId: "attempt@crm.local",
				accepted: options.accepted ?? ["buyer@example.test"],
				snapshot: {
					senderOwnerId: "owner",
					senderAccountId: options.snapshotAccount ?? "account",
					actualFrom: "sender@example.test",
					readReceiptRequested: options.requested ?? true,
					to: [{ email: "buyer@example.test" }],
					cc: [],
					bcc: [],
				},
			}),
		},
		mailReadReceipt: {
			createMany: async (input: {
				data: Prisma.MailReadReceiptCreateManyInput[];
			}) => {
				if (options.failWrite) throw new Error("Storage unavailable");
				for (const row of input.data)
					rows.set(`${row.messageId}:${row.attemptId}`, row);
				return { count: input.data.length };
			},
		},
	} as unknown as Db;
	return { service: new MailReadReceiptService(database), rows };
}

function notification(disposition = "displayed"): NormalizedMailMessage {
	const content = Buffer.from(
		`Final-Recipient: rfc822; buyer@example.test\r\nOriginal-Message-ID: <attempt@crm.local>\r\nDisposition: manual-action/MDN-sent-manually; ${disposition}\r\n`,
	);
	return {
		rfcMessageId: "receipt@example.test",
		rootMessageId: "receipt@example.test",
		subject: "Receipt",
		from: { email: "buyer@example.test", name: null },
		recipients: [],
		body: "",
		bodyHtml: null,
		sentAt: new Date("2026-10-09T00:00:00Z"),
		direction: EmailDirection.INBOUND,
		providerMessageId: "provider",
		folderId: null,
		isRead: false,
		starred: false,
		attachments: [
			{
				filename: "receipt",
				mimeType: "message/disposition-notification",
				size: content.length,
				content,
				contentId: null,
			},
		],
	};
}

it("stores distinct report dispositions and modifiers without changing the original mail's read state", async () => {
	for (const disposition of [
		"displayed",
		"deleted",
		"dispatched",
		"processed",
	]) {
		const test = fixture();
		await test.service.receive(
			config,
			notification(`${disposition}/error`),
			"notification",
		);
		expect(test.rows.get("notification:attempt")?.disposition).toBe(
			disposition,
		);
		expect(test.rows.get("notification:attempt")?.modifiers).toEqual(["error"]);
	}
});

it("rejects unrequested, wrong-account, unaccepted-recipient and unconfirmed mailbox copies", async () => {
	for (const options of [
		{ requested: false },
		{ snapshotAccount: "foreign" },
		{ accepted: ["different@example.test"] },
		{ stored: false },
	]) {
		const test = fixture(options);
		await test.service.receive(config, notification(), "notification");
		expect(test.rows.size).toBe(0);
	}
});

it("does not associate imported, outbound or ambiguous multi-report messages", async () => {
	const test = fixture();
	await test.service.receive(
		{ ...config, source: "import" },
		notification(),
		"notification",
	);
	await test.service.receive(
		config,
		{ ...notification(), direction: EmailDirection.OUTBOUND },
		"notification",
	);
	const message = notification();
	await test.service.receive(
		config,
		{
			...message,
			attachments: [...message.attachments, ...message.attachments],
		},
		"notification",
	);
	expect(test.rows.size).toBe(0);
});

it("rejects suspended receivers and propagates persistence failures for retry", async () => {
	await expect(
		fixture({ disabled: true }).service.receive(
			config,
			notification(),
			"notification",
		),
	).rejects.toThrow("停用");
	await expect(
		fixture({ failWrite: true }).service.receive(
			config,
			notification(),
			"notification",
		),
	).rejects.toThrow("Storage unavailable");
});
