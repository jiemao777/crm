import { describe, expect, it, mock } from "bun:test";
import type { Db, MailboxSyncModel } from "@crm/db";
import { GmailSyncService } from "../src/google/gmail-sync.service";

function harness(
	options: {
		history?: object;
		failure?: boolean;
		cursor?: string;
		seen?: string[];
		mailbox?: string;
		labels?: string[];
		failAfterStoreOnce?: boolean;
		headers?: Array<{ name: string; value: string }>;
	} = {},
) {
	const row = {
		id: "sync",
		userId: "owner",
		cursor:
			options.cursor ??
			JSON.stringify({ historyId: "10", mailbox: "sender@example.test" }),
		autoCreate: false,
	} as MailboxSyncModel;
	const settle = mock(async () => {});
	const markFailed = mock(
		async (_id: string, _reason: string, _cursor?: string | null) => {},
	);
	const seen = new Set(options.seen ?? []);
	let failAfterStore = options.failAfterStoreOnce ?? false;
	const findMany = mock(async () =>
		[...seen].map((providerMessageId) => ({ providerMessageId })),
	);
	const updateMany = mock(async () => ({ count: 1 }));
	const ingest = mock(async (message: { providerMessageId: string }) => {
		const existing = seen.has(message.providerMessageId);
		seen.add(message.providerMessageId);
		if (failAfterStore) {
			failAfterStore = false;
			throw new Error("Receipt persistence failed after storing the message");
		}
		return { status: existing ? "existing" : "written" };
	});
	const getMessage = mock(async (_accessToken: string, id: string) =>
		options.failure
			? { outcome: "failed", reason: "secret@example.test token=PRIVATE" }
			: {
					outcome: "ok",
					data: {
						id,
						labelIds: options.labels,
						internalDate: "1791115200000",
						payload: {
							headers: [
								{ name: "From", value: "buyer@example.test" },
								{ name: "To", value: "sender@example.test" },
								{ name: "Message-ID", value: `<${id}@example.test>` },
								{ name: "Subject", value: "fixture" },
								...(options.headers ?? []),
							],
							mimeType: "text/plain",
							body: { data: Buffer.from("fixture").toString("base64url") },
						},
					},
				},
	);
	const listHistory = mock(
		async () =>
			options.history ?? {
				outcome: "ok",
				data: {
					historyId: "20",
					history: [{ messagesAdded: [{ message: { id: "m1" } }] }],
				},
			},
	);
	const service = new GmailSyncService(
		{ emailMessageSync: { findMany, updateMany } } as unknown as Db,
		{
			profile: async () => ({
				outcome: "ok",
				data: {
					emailAddress: options.mailbox ?? "sender@example.test",
					historyId: "20",
				},
			}),
			listHistory,
			getMessage,
		} as never,
		{
			accessTokenFor: async () => ({ outcome: "ok", accessToken: "synthetic" }),
		} as never,
		{ markRunning: async () => true, settle, markFailed } as never,
		{ forMailbox: async () => ({ ingest }) } as never,
	);
	return {
		service,
		row,
		settle,
		markFailed,
		listHistory,
		findMany,
		updateMany,
		getMessage,
		ingest,
	};
}

describe("Gmail continuity", () => {
	it("replays version one selection from the base history and includes deletion before resuming version two", async () => {
		const f = harness({
			cursor: JSON.stringify({
				historyId: "10",
				mailbox: "sender@example.test",
				historyTypesVersion: 1,
				pageToken: "old-selection",
				offset: 120,
			}),
			history: {
				outcome: "ok",
				data: {
					historyId: "20",
					history: [
						{ messagesDeleted: [{ message: { id: "deleted" } }] },
						{ messagesAdded: [{ message: { id: "new" } }] },
					],
				},
			},
		});
		expect((await f.service.sync(f.row)).status).toBe("synced");
		expect(f.listHistory).toHaveBeenCalledWith("synthetic", {
			startHistoryId: "10",
			pageToken: undefined,
		});
		expect(f.updateMany).toHaveBeenCalledTimes(1);
		expect(f.updateMany.mock.calls[0]).toMatchObject([
			{
				where: {
					userId: "owner",
					providerMessageId: { in: ["deleted"] },
					providerDeletedAt: null,
				},
				data: { inbox: false, folderId: null },
			},
		]);
		expect(f.getMessage).toHaveBeenCalledTimes(1);
		expect(f.getMessage).toHaveBeenCalledWith("synthetic", "new");
		const saved = f.settle.mock.calls[0] as unknown as [
			string,
			{ cursor: string },
		];
		expect(JSON.parse(saved[1].cursor)).toEqual({
			historyId: "20",
			mailbox: "sender@example.test",
			historyTypesVersion: 2,
		});
	});
	it("uses the message SENT label for alias mail without treating received alias mail as sent", async () => {
		for (const [labels, direction] of [
			["SENT", "OUTBOUND"],
			["INBOX", "INBOUND"],
		]) {
			const f = harness({ labels: [labels!] });
			await f.service.sync(f.row);
			expect(f.ingest.mock.calls[0]?.[0]).toMatchObject({
				direction,
				from: { email: "buyer@example.test" },
			});
		}
	});
	it("replays an old history selection from its start instead of skipping label changes", async () => {
		const f = harness({
			cursor: JSON.stringify({
				historyId: "10",
				mailbox: "sender@example.test",
				pageToken: "old-filter-page",
				offset: 120,
			}),
			seen: ["changed"],
			history: {
				outcome: "ok",
				data: {
					historyId: "20",
					history: [
						{
							labelsRemoved: [
								{ message: { id: "changed" }, labelIds: ["INBOX"] },
							],
						},
					],
				},
			},
		});
		await f.service.sync(f.row);
		expect(f.listHistory).toHaveBeenCalledWith("synthetic", {
			startHistoryId: "10",
			pageToken: undefined,
		});
		expect(f.ingest).toHaveBeenCalledTimes(1);
		const saved = f.settle.mock.calls[0] as unknown as [
			string,
			{ cursor: string },
		];
		expect(JSON.parse(saved[1].cursor)).toEqual({
			historyId: "20",
			mailbox: "sender@example.test",
			historyTypesVersion: 2,
		});
	});
	it("fetches label changes once per message using the current provider state", async () => {
		const f = harness({
			seen: ["changed"],
			labels: ["STARRED"],
			history: {
				outcome: "ok",
				data: {
					historyId: "20",
					history: [
						{
							labelsAdded: [
								{ message: { id: "changed" }, labelIds: ["STARRED"] },
							],
							labelsRemoved: [
								{ message: { id: "changed" }, labelIds: ["INBOX"] },
							],
						},
					],
				},
			},
		});
		await f.service.sync(f.row);
		expect(f.getMessage).toHaveBeenCalledTimes(1);
		expect(f.ingest).toHaveBeenCalledTimes(1);
		expect(f.ingest.mock.calls[0]?.[0]).toMatchObject({
			providerMessageId: "changed",
			inbox: false,
			starred: true,
		});
		expect(f.settle).toHaveBeenCalledTimes(1);
	});
	it("maps automatic mail headers into the persisted ingestion flag", async () => {
		for (const [headers, automatic] of [
			[[{ name: "Auto-Submitted", value: "auto-replied" }], true],
			[[{ name: "AUTO-SUBMITTED", value: "no" }], false],
			[
				[
					{
						name: "Auto-Submitted",
						value: "auto-generated; owner-email=owned@example.test",
					},
				],
				true,
			],
			[[], false],
		] as const) {
			const fixture = harness({ headers: [...headers] });
			await fixture.service.sync(fixture.row);
			expect(fixture.ingest.mock.calls[0]?.[0]).toMatchObject({
				autoResponse: automatic,
				receivedAt: new Date(1791115200000),
			});
		}
	});
	it("keeps the provider INBOX fact instead of inferring it from incoming direction", async () => {
		const inbox = harness({ labels: ["INBOX", "UNREAD"] });
		await inbox.service.sync(inbox.row);
		expect(inbox.ingest.mock.calls[0]?.[0]).toMatchObject({
			inbox: true,
			isRead: false,
		});
		const archive = harness({ labels: ["UNREAD"] });
		await archive.service.sync(archive.row);
		expect(archive.ingest.mock.calls[0]?.[0]).toMatchObject({
			inbox: false,
			isRead: false,
		});
	});
	it("persists page tokens without advancing the base history", async () => {
		const f = harness({
			history: {
				outcome: "ok",
				data: { historyId: "20", nextPageToken: "next", history: [] },
			},
		});
		await f.service.sync(f.row);
		const saved = f.settle.mock.calls[0] as unknown as [
			string,
			{ cursor: string; status: string },
		];
		expect(JSON.parse(saved[1].cursor)).toEqual({
			historyId: "10",
			mailbox: "sender@example.test",
			pageToken: "next",
			historyTypesVersion: 2,
		});
		expect(saved[1].status).toBe("RUNNING");
	});

	it("uses the stored page token and only advances history after the last page", async () => {
		const f = harness({
			cursor: JSON.stringify({
				historyId: "10",
				mailbox: "sender@example.test",
				pageToken: "next",
				historyTypesVersion: 2,
			}),
		});
		await f.service.sync(f.row);
		expect(f.listHistory).toHaveBeenCalledWith("synthetic", {
			startHistoryId: "10",
			pageToken: "next",
		});
		const saved = f.settle.mock.calls[0] as unknown as [
			string,
			{ cursor: string; status: string },
		];
		expect(JSON.parse(saved[1].cursor).historyId).toBe("20");
		expect(saved[1].status).toBe("IDLE");
	});

	it("keeps the cursor and reports expiry instead of silently starting from now", async () => {
		const f = harness({
			history: { outcome: "cursor-invalid", reason: "expired PRIVATE" },
		});
		expect((await f.service.sync(f.row)).status).toBe("failed");
		expect(f.settle).not.toHaveBeenCalled();
		expect(f.markFailed.mock.calls[0]?.[1]).not.toContain("PRIVATE");
	});

	it("retains the cursor on message failure and strips provider secrets", async () => {
		const f = harness({ failure: true });
		const result = await f.service.sync(f.row);
		expect(result.status).toBe("failed");
		expect(result.reason).not.toContain("PRIVATE");
		expect(result.reason).not.toContain("secret@example.test");
		expect(f.settle).not.toHaveBeenCalled();
	});

	it("replays existing copies through ingestion before advancing the cursor", async () => {
		const f = harness({ seen: ["m1"] });
		await f.service.sync(f.row);
		expect(f.getMessage).toHaveBeenCalledWith("synthetic", "m1");
		expect(f.ingest).toHaveBeenCalledTimes(1);
		expect(f.settle).toHaveBeenCalledTimes(1);
	});

	it("retries post-storage processing after a failure without treating stored copies as completed", async () => {
		const f = harness({ failAfterStoreOnce: true });
		expect((await f.service.sync(f.row)).status).toBe("failed");
		expect(f.settle).not.toHaveBeenCalled();
		expect((await f.service.sync(f.row)).status).toBe("synced");
		expect(f.ingest).toHaveBeenCalledTimes(2);
		expect(f.settle).toHaveBeenCalledTimes(1);
	});

	it("rejects a changed sending account before reading history", async () => {
		const f = harness({ mailbox: "changed@example.test" });
		expect((await f.service.sync(f.row)).status).toBe("failed");
		expect(f.listHistory).not.toHaveBeenCalled();
	});

	it("processes a capped page across ticks without skipping its tail", async () => {
		const f = harness({
			history: {
				outcome: "ok",
				data: {
					historyId: "20",
					history: [
						{
							messagesAdded: Array.from({ length: 125 }, (_, i) => ({
								message: { id: `m${i}` },
							})),
						},
					],
				},
			},
		});
		await f.service.sync(f.row);
		expect(f.getMessage).toHaveBeenCalledTimes(120);
		const saved = f.settle.mock.calls[0] as unknown as [
			string,
			{ cursor: string; status: string },
		];
		expect(JSON.parse(saved[1].cursor).historyId).toBe("10");
		await f.service.sync({ ...f.row, cursor: saved[1].cursor });
		expect(f.getMessage).toHaveBeenCalledTimes(125);
		const last = f.settle.mock.calls[1] as unknown as [
			string,
			{ cursor: string; status: string },
		];
		expect(JSON.parse(last[1].cursor).historyId).toBe("20");
	});
});
