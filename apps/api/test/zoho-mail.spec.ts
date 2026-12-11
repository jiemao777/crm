import { describe, expect, it, mock } from "bun:test";
import {
	type Db,
	GoogleSyncStatus,
	type ZohoMailboxFolderModel,
	type ZohoMailboxModel,
} from "@crm/db";
import type { ImapFlow } from "imapflow";
import type {
	MailboxIngestionSession,
	MailIngestionService,
	NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";
import type { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";
import { ZohoMailService } from "../src/zoho/zoho-mail.service";

const SOURCE_CHUNK_BYTES = 2 * 1024 * 1024;

it("allows up to 45 seconds for the IMAP server greeting", () => {
	const service = new ZohoMailService(
		{} as Db,
		{} as ZohoCredentialsService,
		{} as MailIngestionService,
	);
	const client: ImapFlow = Reflect.get(service, "client").call(service, {
		email: "owner@example.test",
		host: "imap.example.test",
		password: "private-test-password",
	});
	try {
		expect(Reflect.get(client, "options").greetingTimeout).toBe(45_000);
	} finally {
		client.close();
	}
});

function syncHarness(...connectErrors: Error[]) {
	const row: ZohoMailboxModel & { folders: ZohoMailboxFolderModel[] } = {
		id: "mailbox",
		userId: "owner",
		email: "owner@example.test",
		host: "imap.263.net",
		port: 993,
		secure: true,
		encryptedPassword: "encrypted",
		status: GoogleSyncStatus.IDLE,
		lastSyncedAt: null,
		lastError: null,
		retryAfter: null,
		autoCreate: false,
		createdAt: new Date(0),
		updatedAt: new Date(0),
		folders: [],
	};
	const update = mock(async () => ({}));
	const forMailbox = mock(async () => ({}));
	const service = new ZohoMailService(
		{
			mailboxAccount: { update, updateMany: async () => ({ count: 1 }) },
		} as unknown as Db,
		{
			isConfigured: () => true,
			decrypt: () => "private-test-password",
		} as unknown as ZohoCredentialsService,
		{ forMailbox } as unknown as MailIngestionService,
	);
	const warn = mock(() => {});
	Reflect.get(service, "logger").warn = warn;
	const events: string[] = [];
	let attempts = 0;
	Reflect.set(service, "client", () => {
		const attempt = ++attempts;
		return {
			connect: async () => {
				events.push(`connect ${attempt}`);
				const error = connectErrors[attempt - 1];
				if (error) throw error;
			},
			close: () => events.push(`close ${attempt}`),
		};
	});
	return {
		run: () => service.sync(row, row.id),
		update,
		forMailbox,
		warn,
		events,
	};
}

it("closes the first IMAP client before retrying a greeting timeout", async () => {
	const { run, events, forMailbox, update } = syncHarness(
		Object.assign(
			new Error("Failed to receive greeting from server in required time"),
			{
				code: "GREETING_TIMEOUT",
			},
		),
	);
	expect(await run()).toMatchObject({ status: "synced", messagesWritten: 0 });
	expect(events).toEqual(["connect 1", "close 1", "connect 2", "close 2"]);
	expect(forMailbox).toHaveBeenCalledTimes(1);
	expect(update).toHaveBeenCalledTimes(1);
	expect(update).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				status: GoogleSyncStatus.IDLE,
				lastError: null,
			}),
		}),
	);
});

it("does not retry an IMAP authentication failure", async () => {
	const { run, events, forMailbox, update } = syncHarness(
		Object.assign(new Error("Login failed"), {
			authenticationFailed: true,
			code: "ETIMEOUT",
		}),
	);
	expect(await run()).toMatchObject({ status: "reconnect" });
	expect(events).toEqual(["connect 1", "close 1"]);
	expect(forMailbox).not.toHaveBeenCalled();
	expect(update).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				status: GoogleSyncStatus.NEEDS_RECONNECT,
			}),
		}),
	);
});

it("does not reconnect when an error occurs after IMAP connect succeeds", async () => {
	const { run, events, forMailbox, warn } = syncHarness();
	forMailbox.mockRejectedValueOnce(
		Object.assign(new Error("Socket timeout"), { code: "ETIMEOUT" }),
	);
	expect(await run()).toMatchObject({ status: "failed" });
	expect(events).toEqual(["connect 1", "close 1"]);
	expect(warn).toHaveBeenCalledWith(
		expect.objectContaining({ reasonCode: "network_timeout" }),
	);
});

it.each([
	["GREETING_TIMEOUT", "network_timeout", "连接 IMAP 服务器超时"],
	["ClosedAfterConnectTLS", "network_error", "IMAP 连接出现网络错误"],
])(
	"classifies %s as %s after the single IMAP connect retry fails",
	async (code, reasonCode, safeMessage) => {
		const error = Object.assign(new Error("IMAP command failed"), { code });
		const { run, events, forMailbox, update, warn } = syncHarness(error, error);
		expect(await run()).toMatchObject({
			status: "failed",
			reason: expect.stringContaining(safeMessage),
		});
		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({ step: "connect", errorCode: code, reasonCode }),
		);
		expect(events).toEqual(["connect 1", "close 1", "connect 2", "close 2"]);
		expect(forMailbox).not.toHaveBeenCalled();
		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({ status: GoogleSyncStatus.FAILED }),
			}),
		);
	},
);

it("contains post-connect IMAP transport errors without leaking credentials", () => {
	const service = new ZohoMailService(
		{} as Db,
		{} as ZohoCredentialsService,
		{} as MailIngestionService,
	);
	const warn = mock(() => {});
	Reflect.get(service, "logger").warn = warn;
	for (const code of ["ETIMEDOUT", "ECONNRESET"]) {
		const client: ImapFlow = Reflect.get(service, "client").call(service, {
			email: "owner@example.test",
			host: "imap.example.test",
			password: "private-test-password",
		});
		const error = Object.assign(new Error("private-test-password"), { code });
		expect(() =>
			Reflect.get(client, "emitError").call(client, error),
		).not.toThrow();
		client.close();
	}
	expect(warn).toHaveBeenCalledTimes(2);
	expect(JSON.stringify(warn.mock.calls)).not.toContain(
		"private-test-password",
	);
});

function mimeMessage(content: Buffer): Buffer {
	const base64 =
		content
			.toString("base64")
			.match(/.{1,76}/g)
			?.join("\r\n") ?? "";
	return Buffer.from(
		[
			"From: Sender <sender@example.com>",
			"To: Owner <owner@example.com>",
			"Date: Mon, 28 Sep 2026 01:00:00 +0000",
			"Message-ID: <photos@example.com>",
			"Subject: Photos",
			"MIME-Version: 1.0",
			'Content-Type: multipart/mixed; boundary="photos"',
			"",
			"--photos",
			"Content-Type: text/plain; charset=utf-8",
			"",
			"Here are the photos.",
			"--photos",
			'Content-Type: image/jpeg; name="first.jpg"',
			"Content-Transfer-Encoding: base64",
			'Content-Disposition: inline; filename="first.jpg"',
			"Content-ID: <first>",
			"",
			base64,
			"--photos",
			'Content-Type: image/jpeg; name="last.jpg"',
			"Content-Transfer-Encoding: base64",
			'Content-Disposition: inline; filename="last.jpg"',
			"Content-ID: <last>",
			"",
			Buffer.from("last-photo").toString("base64"),
			"--photos--",
		].join("\r\n"),
	);
}

function harness(
	source: Buffer,
	declaredSize = source.length,
	search: () => Promise<number[] | false> = async () => [1],
	maxRequest = Number.POSITIVE_INFINITY,
) {
	const captured: NormalizedMailMessage[] = [];
	const update = mock(async () => ({}));
	const ingest = mock(async (message: NormalizedMailMessage) => {
		captured.push(message);
		return { status: "written" };
	});
	const db = {
		zohoMailboxFolder: { update, updateMany: update },
	} as unknown as Db;
	const service = new ZohoMailService(
		db,
		{} as ZohoCredentialsService,
		{} as MailIngestionService,
	);
	Reflect.get(service, "logger").warn = mock(() => {});
	let fetchQuery: { source: { maxLength: number }; size?: boolean } | undefined;
	const requests: { start: number; maxLength: number }[] = [];
	const client = {
		mailboxOpen: async () => ({ uidValidity: 123n, uidNext: 2 }),
		search,
		fetch: async function* (
			_ids: number[],
			query: { source: { maxLength: number }; size?: boolean },
		) {
			fetchQuery = query;
			if (query.source.maxLength > maxRequest)
				throw new Error("IMAP literal timed out");
			yield {
				uid: 1,
				flags: new Set<string>(),
				size: declaredSize,
				source: source.subarray(0, query.source.maxLength),
			};
		},
		fetchOne: async (
			uid: number,
			query: { source: { start: number; maxLength: number } },
		) => {
			const { start, maxLength } = query.source;
			if (maxLength > maxRequest) throw new Error("IMAP literal timed out");
			requests.push({ start, maxLength });
			return { uid, source: source.subarray(start, start + maxLength) };
		},
	} as unknown as ImapFlow;
	const row = {
		userId: "owner",
		email: "owner@example.com",
	} as ZohoMailboxModel;
	const folder = {
		id: "folder",
		path: "INBOX",
		kind: "INBOX",
		uidValidity: "123",
		lastUid: 0,
	} as ZohoMailboxFolderModel;
	const session = { ingest } as unknown as MailboxIngestionSession;
	const sync = service as unknown as {
		syncFolder(
			client: ImapFlow,
			row: ZohoMailboxModel,
			folder: ZohoMailboxFolderModel,
			session: MailboxIngestionSession,
		): Promise<number>;
	};
	return {
		captured,
		ingest,
		update,
		requests,
		query: () => fetchQuery,
		run: () => sync.syncFolder(client, row, folder, session),
	};
}

it("keeps an unsuccessful UID search distinct from an empty folder", async () => {
	const source = Buffer.alloc(0);
	const failed = harness(source, 0, async () => false);
	await expect(failed.run()).rejects.toThrow("UID SEARCH");
	expect(failed.update).not.toHaveBeenCalled();
	expect(failed.ingest).not.toHaveBeenCalled();

	const empty = harness(source, 0, async () => []);
	expect(await empty.run()).toBe(0);
	expect(empty.update).not.toHaveBeenCalled();
	expect(empty.ingest).not.toHaveBeenCalled();
});

it("IMAP MIME parsing preserves automatic reply classification", async () => {
	for (const [header, automatic] of [
		["Auto-Submitted: auto-replied", true],
		["Auto-Submitted: no", false],
		["", false],
	] as const) {
		const source = Buffer.from(
			[
				"From: Sender <sender@example.test>",
				"To: Owner <owner@example.com>",
				"Message-ID: <owned-auto@example.test>",
				"Date: Sun, 11 Oct 2026 10:00:00 +0000",
				"Subject: Owned automatic classification",
				"Content-Type: text/plain; charset=utf-8",
				...(header ? [header] : []),
				"",
				"Owned test message",
			].join("\r\n"),
		);
		const fixture = harness(source);
		await fixture.run();
		expect(fixture.captured).toHaveLength(1);
		expect(fixture.captured[0]?.autoResponse).toBe(automatic);
	}
});

describe("Zoho complete MIME ingestion", () => {
	it("removes database-incompatible null characters from decoded mail bodies", async () => {
		const raw = Buffer.from(
			[
				"From: sender@example.test",
				"To: owner@example.test",
				"Date: Mon, 28 Sep 2026 01:00:00 +0000",
				"Message-ID: <nul@example.test>",
				"Subject: Old notification",
				"Content-Type: text/html; charset=utf-8",
				"",
				"<p>One\0 two</p>",
			].join("\r\n"),
		);
		const fixture = harness(raw);
		await fixture.run();
		expect(fixture.captured[0]?.bodyHtml).toContain("One two");
		expect(fixture.captured[0]?.body).not.toContain("\0");
	});
	it("downloads large IMAP attachments in bounded 2 MiB ranges before advancing the cursor", async () => {
		const content = Buffer.alloc(3 * 1024 * 1024 + 137, 7);
		const source = mimeMessage(content);
		expect(source.length).toBeGreaterThan(SOURCE_CHUNK_BYTES * 2);
		const test = harness(
			source,
			source.length,
			async () => [1],
			SOURCE_CHUNK_BYTES,
		);
		expect(await test.run()).toBe(1);
		expect(test.captured[0]?.attachments[0]?.content.equals(content)).toBe(
			true,
		);
		expect(test.update).toHaveBeenCalledTimes(1);
		expect(test.requests.length).toBeGreaterThan(1);
		expect(
			test.requests.every((request) => request.maxLength <= SOURCE_CHUNK_BYTES),
		).toBe(true);
		let expectedStart = SOURCE_CHUNK_BYTES;
		for (const request of test.requests) {
			expect(request.start).toBe(expectedStart);
			expectedStart += request.maxLength;
		}
		expect(expectedStart).toBe(source.length);
	});

	it("rejects a server-truncated chunk without advancing the cursor", async () => {
		const source = mimeMessage(Buffer.alloc(3 * 1024 * 1024, 3));
		expect(source.length).toBeGreaterThan(SOURCE_CHUNK_BYTES);
		const truncated = harness(
			source,
			source.length + 53,
			async () => [1],
			SOURCE_CHUNK_BYTES,
		);
		await expect(truncated.run()).rejects.toThrow("Incomplete");
		expect(truncated.update).not.toHaveBeenCalled();
		expect(truncated.ingest).not.toHaveBeenCalled();
	});
	it("passes a plain-text contact-form inquiry through ingestion intact", async () => {
		const body =
			"From: Buyer <buyer@example.test>\nSubject: Glassware inquiry\nMessage: Please quote 500 glasses.";
		const source = Buffer.from(
			[
				"From: Website <website@example.test>",
				"To: Owner <owner@example.com>",
				"Date: Mon, 5 Oct 2026 15:46:25 +0000",
				"Message-ID: <inquiry@example.test>",
				"Subject: Glassware inquiry from Buyer",
				"MIME-Version: 1.0",
				"Content-Type: text/plain; charset=utf-8",
				"",
				body,
			].join("\r\n"),
		);
		const test = harness(source);
		expect(await test.run()).toBe(1);
		expect(test.captured[0]?.body).toBe(body);
		expect(test.captured[0]?.bodyHtml).toBeNull();
		expect(test.captured[0]?.attachments).toHaveLength(0);
		expect(test.requests).toHaveLength(0);
	});

	it("preserves attachments beyond the old 10 MiB source cutoff", async () => {
		const content = Buffer.alloc(8 * 1024 * 1024, 1);
		const source = mimeMessage(content);
		expect(source.length).toBeGreaterThan(10 * 1024 * 1024);
		const test = harness(source);
		expect(await test.run()).toBe(1);
		expect(test.captured[0]?.attachments).toHaveLength(2);
		expect(test.captured[0]?.attachments?.[0]?.content?.length).toBe(
			content.length,
		);
		expect(test.captured[0]?.attachments?.[1]?.contentId).toBe("<last>");
		expect(test.query()?.size).toBe(true);
		expect(test.requests.length).toBeLessThan(20);
		expect(
			test.requests.every((request) => request.maxLength <= SOURCE_CHUNK_BYTES),
		).toBe(true);
	});

	it("does not ingest a source shorter than its advertised MIME size", async () => {
		const source = mimeMessage(Buffer.from("photo"));
		const test = harness(source, source.length + 100);
		await expect(test.run()).rejects.toThrow("Incomplete");
		expect(test.ingest).not.toHaveBeenCalled();
		expect(test.update).not.toHaveBeenCalled();
	});

	it("keeps oversized messages bounded and never stores partial attachments", async () => {
		const test = harness(mimeMessage(Buffer.from("photo")), 51 * 1024 * 1024);
		await expect(test.run()).rejects.toThrow("Incomplete");
		expect(test.ingest).not.toHaveBeenCalled();
		expect(test.update).not.toHaveBeenCalled();
		expect(test.query()?.source.maxLength).toBe(SOURCE_CHUNK_BYTES);
		expect(test.requests).toHaveLength(0);
	});

	it("preserves case-sensitive originalRfcMessageId and reply references when parsing IMAP mail", async () => {
		const raw = Buffer.from(
			[
				"From: Buyer <buyer@example.test>",
				"To: Sales <sales@example.test>",
				"Subject: Re: Sample decanter",
				"Date: Fri, 11 Dec 2026 14:59:52 +0000",
				"Message-ID: <CAkReplyMixedCase02@mail.example.test>",
				"In-Reply-To: <CAJoParentMixedCase01@mail.example.test>",
				"References: <Root-01@example.test> <CAJoParentMixedCase01@mail.example.test>",
				"Content-Type: text/plain; charset=utf-8",
				"",
				"Please send the invoice.",
				"",
			].join("\r\n"),
		);
		const test = harness(raw);
		await test.run();
		expect(test.captured).toHaveLength(1);
		expect(test.captured[0]?.rfcMessageId).toBe(
			"cakreplymixedcase02@mail.example.test",
		);
		expect(test.captured[0]?.originalRfcMessageId).toBe(
			"<CAkReplyMixedCase02@mail.example.test>",
		);
		expect(test.captured[0]?.replyReferences).toBe(
			"<Root-01@example.test> <CAJoParentMixedCase01@mail.example.test>",
		);
	});
});
