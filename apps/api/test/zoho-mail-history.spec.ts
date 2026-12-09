import { describe, expect, it, mock } from "bun:test";
import type { Db } from "@crm/db";
import type { ImapFlow } from "imapflow";
import type {
	MailboxIngestionSession,
	MailIngestionService,
	NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";
import type { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";
import { ZohoMailService } from "../src/zoho/zoho-mail.service";

function messageSource(uid: number): Buffer {
	return Buffer.from(
		[
			`From: Sender <sender-${uid}@example.test>`,
			"To: Owner <owner@example.com>",
			"Date: Mon, 28 Sep 2026 01:00:00 +0000",
			`Message-ID: <history-${uid}@example.test>`,
			`Subject: History ${uid}`,
			"Content-Type: text/plain; charset=utf-8",
			"",
			`Historical body ${uid}`,
		].join("\r\n"),
	);
}

function unparseableSource(): Buffer {
	return Buffer.from(
		[
			"To: Owner <owner@example.com>",
			"Subject: Missing required headers",
			"Content-Type: text/plain; charset=utf-8",
			"",
			"Bad historical body",
		].join("\r\n"),
	);
}

type HistoryHarnessOptions = {
	ids: number[];
	sources?: Map<number, Buffer>;
	declaredSizes?: Map<number, number>;
	failFetch?: Error;
};

function historyHarness(options: HistoryHarnessOptions) {
	const captured: NormalizedMailMessage[] = [];
	const fetches: number[][] = [];
	const updates: {
		where: Record<string, unknown>;
		data: Record<string, unknown>;
	}[] = [];
	const skips: Record<string, unknown>[] = [];
	const ingest = mock(async (message: NormalizedMailMessage) => {
		captured.push(message);
		return { status: "written" };
	});
	const db = {
		mailboxAccountFolder: {
			updateMany: mock(
				async (args: {
					where: Record<string, unknown>;
					data: Record<string, unknown>;
				}) => {
					updates.push(args);
					return {};
				},
			),
		},
		mailIngestSkip: {
			createMany: mock(async (args: { data: Record<string, unknown>[] }) => {
				skips.push(...args.data);
				return { count: args.data.length };
			}),
		},
	} as unknown as Db;
	const ingestion = {
		forMailbox: async () => ({ ingest }) as unknown as MailboxIngestionSession,
	} as unknown as MailIngestionService;
	const service = new ZohoMailService(
		db,
		{} as ZohoCredentialsService,
		ingestion,
	);
	const warn = mock((_entry?: Record<string, unknown>) => {});
	Reflect.get(service, "logger").warn = warn;
	const client = {
		search: async () => options.ids,
		fetch: async function* (
			ids: number[],
			query: { source: { maxLength: number } },
		) {
			fetches.push([...ids]);
			if (options.failFetch) throw options.failFetch;
			for (const uid of ids) {
				const source = options.sources?.get(uid) ?? messageSource(uid);
				yield {
					uid,
					flags: new Set<string>(),
					size: options.declaredSizes?.get(uid) ?? source.length,
					source: source.subarray(0, query.source.maxLength),
				};
			}
		},
	} as unknown as ImapFlow;
	const row = {
		id: "mailbox",
		userId: "owner",
		email: "owner@example.com",
	} as Parameters<ZohoMailService["sync"]>[0];
	const folder = {
		id: "folder",
		mailboxId: "mailbox",
		path: "INBOX",
		kind: "INBOX",
		uidValidity: "123",
		lastUid: 30,
		initialInboxThroughUid: 30,
	} as Parameters<ZohoMailService["sync"]>[0]["folders"][number];
	const history = service as unknown as {
		syncFolderHistory(
			client: ImapFlow,
			row: Parameters<ZohoMailService["sync"]>[0],
			folder: Parameters<ZohoMailService["sync"]>[0]["folders"][number],
			accountId: string,
			throughUid: number,
			trace: unknown,
		): Promise<number>;
	};
	const trace = {
		folder: "INBOX",
		step: "searchNew",
		stepAt: Date.now(),
		startedAt: Date.now(),
		folders: [],
	};
	return {
		captured,
		capturedIds: () => captured.map((message) => message.providerMessageId),
		fetches,
		skips,
		updates,
		warn,
		run: () =>
			history.syncFolderHistory(client, row, folder, "account", 30, trace),
	};
}

describe("Zoho IMAP history backfill", () => {
	it("fetches and advances the cursor one historical message at a time", async () => {
		const fixture = historyHarness({ ids: [30, 20, 10] });

		expect(await fixture.run()).toBe(3);

		expect(fixture.fetches).toEqual([[30], [20], [10]]);
		expect(fixture.capturedIds()).toEqual(["30", "20", "10"]);
		expect(
			fixture.updates.map((update) => update.data.initialInboxThroughUid),
		).toEqual([29, 19, null]);
		expect(
			fixture.updates.map((update) => update.where.initialInboxThroughUid),
		).toEqual([30, 29, 19]);
	});

	it("records and skips an unparseable message without blocking the cursor", async () => {
		const fixture = historyHarness({
			ids: [3, 2, 1],
			sources: new Map([[2, unparseableSource()]]),
		});

		expect(await fixture.run()).toBe(2);

		expect(fixture.capturedIds()).toEqual(["3", "1"]);
		expect(fixture.skips).toHaveLength(1);
		expect(fixture.skips[0]).toMatchObject({
			mailboxAccountId: "account",
			providerMessageId: "2",
			createdByUserId: "owner",
		});
		expect(String(fixture.skips[0]?.note)).toContain("Unparsed");
		expect(
			fixture.updates.map((update) => update.data.initialInboxThroughUid),
		).toEqual([2, 1, null]);
		const skipLog = fixture.warn.mock.calls.find(
			(call) => call[0]?.reason === "unparsed_message" && call[0]?.uid === 2,
		);
		expect(skipLog?.[0]).toMatchObject({
			reason: "unparsed_message",
			folder: "INBOX",
			uid: 2,
		});
		expect(JSON.stringify(skipLog)).not.toContain("Bad historical body");
	});

	it("aborts on a truncated source and never advances past that UID", async () => {
		const source = messageSource(1);
		const fixture = historyHarness({
			ids: [1],
			sources: new Map([[1, source]]),
			declaredSizes: new Map([[1, source.length + 10]]),
		});

		await expect(fixture.run()).rejects.toThrow("Incomplete");

		expect(fixture.updates).toHaveLength(0);
		expect(fixture.skips).toHaveLength(0);
		expect(fixture.captured).toHaveLength(0);
	});

	it("aborts on an IMAP timeout instead of treating it as a bad message", async () => {
		const timeout = Object.assign(new Error("Command timed out"), {
			code: "ETIMEDOUT",
		});
		const fixture = historyHarness({ ids: [1], failFetch: timeout });

		await expect(fixture.run()).rejects.toThrow("Command timed out");

		expect(fixture.updates).toHaveLength(0);
		expect(fixture.skips).toHaveLength(0);
		expect(fixture.captured).toHaveLength(0);
	});
});

function folderModel(
	id: string,
	path: string,
	kind: "INBOX" | "SENT" | "OTHER",
) {
	return {
		id,
		mailboxId: "mailbox",
		path,
		kind,
		uidValidity: "1",
		lastUid: 0,
		initialInboxThroughUid: null,
	};
}

it("syncs INBOX first, then SENT, then other folders, with junk and deleted last", async () => {
	const opened: string[] = [];
	const db = {
		mailboxAccount: {
			updateMany: mock(async () => ({ count: 1 })),
			update: mock(async () => ({})),
		},
		emailMessageSync: { findMany: mock(async () => []) },
	} as unknown as Db;
	const credentials = {
		isConfigured: () => true,
		decrypt: () => "private-test-password",
	} as unknown as ZohoCredentialsService;
	const ingestion = {
		forMailbox: async () => ({ ingest: async () => ({ status: "existing" }) }),
	} as unknown as MailIngestionService;
	const service = new ZohoMailService(db, credentials, ingestion);
	Reflect.get(service, "logger").warn = mock(() => {});
	const client = {
		usable: true,
		connect: async () => {},
		logout: async () => {},
		close: () => {},
		mailboxOpen: async (path: string) => {
			opened.push(path);
			return { uidValidity: 1n, uidNext: 1, exists: 0 };
		},
		search: async () => [],
	};
	Reflect.set(service, "client", () => client);
	const row = {
		id: "mailbox",
		userId: "owner",
		email: "owner@example.com",
		host: "imap.263.net",
		port: 993,
		secure: true,
		encryptedPassword: "encrypted",
		autoCreate: false,
		folders: [
			folderModel("other-a", "Business A", "OTHER"),
			folderModel("junk", "垃圾邮件", "OTHER"),
			folderModel("inbox", "INBOX", "INBOX"),
			folderModel("sent", "已发送邮件", "SENT"),
			folderModel("deleted", "已删除", "OTHER"),
			folderModel("other-b", "Business B", "OTHER"),
		],
	};
	Reflect.set(service, "client", () => client);

	const outcome = await service.sync(
		row as unknown as Parameters<ZohoMailService["sync"]>[0],
		"account",
	);

	expect(outcome.status).toBe("synced");
	expect(opened).toEqual([
		"INBOX",
		"已发送邮件",
		"Business A",
		"Business B",
		"垃圾邮件",
		"已删除",
	]);
});

it("logs a safe internal reasonCode for each sync failure class", async () => {
	const cases: [string, string | null, string][] = [
		["Command timed out", "ETIMEDOUT", "network_timeout"],
		[
			"Incomplete message source; cursor was not advanced.",
			null,
			"incomplete_source",
		],
		["Missing source; cursor was not advanced.", null, "missing_source"],
		[
			"Incomplete message batch; cursor was not advanced.",
			null,
			"incomplete_batch",
		],
		["Unparsed message; cursor was not advanced.", null, "unparsed_message"],
		[
			"UIDVALIDITY changed; continuity requires review.",
			null,
			"uidvalidity_changed",
		],
		["IMAP UID SEARCH for new mail failed.", null, "imap_search_failed"],
	];
	const row = {
		id: "mailbox",
		userId: "owner",
		email: "owner@example.com",
	} as Parameters<ZohoMailService["sync"]>[0];

	for (const [message, code, expected] of cases) {
		const db = {
			mailboxAccount: { update: mock(async () => ({})) },
		} as unknown as Db;
		const service = new ZohoMailService(
			db,
			{} as ZohoCredentialsService,
			{} as MailIngestionService,
		);
		const warn = mock((_entry?: Record<string, unknown>) => {});
		Reflect.get(service, "logger").warn = warn;
		const failure = service as unknown as {
			handleFailure(
				row: Parameters<ZohoMailService["sync"]>[0],
				error: unknown,
				mailboxAccountId: string,
			): Promise<{ status: string }>;
		};

		await failure.handleFailure(
			row,
			code ? Object.assign(new Error(message), { code }) : new Error(message),
			"account",
		);

		const entry = warn.mock.calls[0]?.[0];
		expect(entry?.reasonCode).toBe(expected);
		expect(JSON.stringify(entry)).not.toContain("private-test-password");
	}
});
