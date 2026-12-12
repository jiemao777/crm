import { beforeAll, expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { listFailedAttempts } from "../src/mail/mail-failed-attempts";
import { listMailThreads } from "../src/mail/mail-list";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned database required");
beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Mail boundary",
			slug: "boundary",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: false } });
	for (const id of ["boundary-owner", "boundary-other"]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	for (const id of ["boundary-a", "boundary-b", "boundary-c"]) {
		await db.emailThread.create({
			data: {
				id,
				rootMessageId: id,
				subject: id,
				firstMessageAt: new Date("2026-10-01T00:00:00Z"),
				lastMessageAt: new Date("2026-10-31T00:00:00Z"),
				messageCount: 99,
			},
		});
	}
	for (const [id, threadId, date, owner] of [
		["a-old", "boundary-a", "2026-10-10T23:59:00Z", "boundary-owner"],
		["a-new", "boundary-a", "2026-10-13T08:00:00Z", "boundary-owner"],
		["b-old", "boundary-b", "2026-10-12T07:59:00Z", "boundary-owner"],
		["b-new", "boundary-b", "2026-10-13T08:00:00Z", "boundary-owner"],
		["c-new", "boundary-c", "2026-10-12T08:00:00Z", "boundary-owner"],
		["a-hidden", "boundary-a", "2026-10-31T00:00:00Z", "boundary-other"],
	]) {
		if (!id || !threadId || !date || !owner) throw Error("Fixture missing");
		await db.emailMessage.create({
			data: {
				id,
				threadId,
				rfcMessageId: id,
				syncedByUserId: owner,
				direction: "INBOUND",
				fromEmail: "buyer@example.test",
				fromName: "Yulia Boundary",
				recipients: [
					{ kind: "to", email: "owner@example.test", name: "Anna Desk" },
				],
				subject: threadId,
				body: "Synthetic",
				snippet: "Synthetic",
				sentAt: new Date(date),
				syncs: {
					create: {
						userId: owner,
						source: "gmail",
						direction: "INBOUND",
						inbox: true,
					},
				},
			},
		});
	}
});

test("mixed-date conversations paginate without borrowing hidden mail", async () => {
	const first = await listMailThreads(
		db,
		{ folder: "inbox", limit: 1 },
		"boundary-owner",
	);
	expect(first.threads.map((row) => row.id)).toEqual(["boundary-b"]);
	expect(first.threads[0]?.messageCount).toBe(2);
	expect(first.threads[0]?.lastMessageAt).toBe("2026-10-13T08:00:00.000Z");
	expect(first.nextCursor).not.toBeNull();
	const second = await listMailThreads(
		db,
		{ folder: "inbox", limit: 1, cursor: first.nextCursor ?? undefined },
		"boundary-owner",
	);
	expect(second.threads.map((row) => row.id)).toEqual(["boundary-a"]);
	expect(second.threads[0]?.messageCount).toBe(2);
	expect(second.threads[0]?.latest.id).toBe("a-new");
	expect(second.threads[0]?.lastMessageAt).toBe("2026-10-13T08:00:00.000Z");
	const third = await listMailThreads(
		db,
		{ folder: "inbox", limit: 1, cursor: second.nextCursor ?? undefined },
		"boundary-owner",
	);
	expect(third.threads.map((row) => row.id)).toEqual(["boundary-c"]);
	expect(third.nextCursor).toBeNull();
	expect(
		new Set(
			[...first.threads, ...second.threads, ...third.threads].map(
				(row) => row.id,
			),
		).size,
	).toBe(3);
	const both = await listMailThreads(
		db,
		{
			folder: "inbox",
			from: "YULIA",
			to: "anna",
			addressMatch: "ALL",
			limit: 20,
		},
		"boundary-owner",
	);
	expect(both.threads).toHaveLength(3);
	expect(both.threads.every((row) => row.messageCount <= 2)).toBe(true);
	await expect(
		listMailThreads(
			db,
			{ folder: "inbox", limit: 1, cursor: "invalid" },
			"boundary-owner",
		),
	).rejects.toThrow();
});
test("single-message pages split ties by id and stay within the visible mailbox", async () => {
	const input = { folder: "inbox", aggregate: false, limit: 2 };
	const list = (options: { cursor?: string; page?: number }) =>
		listMailThreads(db, { ...input, ...options }, "boundary-owner");
	const first = await list({ page: 1 });
	expect(first).toMatchObject({
		total: 5,
		pages: 3,
		nextCursor: "2026-10-13T08:00:00.000Z|a-new",
	});
	expect(first.threads.map((row) => row.rowKey)).toEqual(["b-new", "a-new"]);
	const tied = await list({ cursor: "2026-10-13T08:00:00.000Z|b-new" });
	expect(tied.threads.map((row) => row.rowKey)).toEqual(["a-new", "c-new"]);
	const second = await list({ cursor: first.nextCursor ?? undefined });
	expect(second.threads.map((row) => row.rowKey)).toEqual(["c-new", "b-old"]);
	const last = await list({ page: 9 });
	expect(last).toMatchObject({ page: 3, nextCursor: null });
	expect(last.threads.map((row) => row.rowKey)).toEqual(["a-old"]);
	expect(last.threads[0]?.messageCount).toBe(1);
	expect(last.threads[0]?.firstMessageAt).toBe(last.threads[0]?.lastMessageAt);
});
test("failed snapshots search sender names, To and CC without including Bcc", async () => {
	await db.emailSendAttempt.create({
		data: {
			id: "boundary-failed",
			userId: "boundary-owner",
			messageId: "boundary-failed",
			outcome: "REJECTED",
			fromEmail: "sender@example.test",
			snapshot: {
				senderOwnerId: "boundary-owner",
				fromName: "Yulia Failed",
				to: [{ email: "buyer@example.test", name: "Anna Desk" }],
				cc: [{ email: "ops@example.test", name: "Ops Team" }],
				bcc: [{ email: "hidden@example.test", name: "Hidden Partner" }],
				subject: "Boundary failure",
				body: "Synthetic",
				threadId: null,
				inReplyTo: null,
				references: null,
			},
		},
	});
	for (const [filter, wanted] of [
		[{ from: "YULIA" }, true],
		[{ address: "Failed" }, true],
		[{ to: "Ops" }, true],
		[{ from: "Yulia", to: "Anna", addressMatch: "ALL" }, true],
		[{ from: "Nobody", to: "Anna", addressMatch: "ALL" }, false],
		[{ from: "Nobody", to: "Anna", addressMatch: "ANY" }, true],
		[{ to: "Hidden Partner" }, false],
		[{ from: "%" }, false],
		[{ to: "_" }, false],
	] as const) {
		const found = await listFailedAttempts(db, ["boundary-owner"], {
			folder: "all",
			limit: 20,
			...filter,
		});
		expect(found.items.map((row) => row.id)).toEqual(
			wanted ? ["boundary-failed"] : [],
		);
	}
});
