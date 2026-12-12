import { expect, test } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import { listMailThreads, mailListSelection } from "../src/mail/mail-list";
import { threadAttachmentGroups } from "../src/mail/mail-list-attachments";
import { mailListPage } from "../src/mail/mail-list-page";

test("attachment counts cover large visible threads with at most two concurrent batches", async () => {
	const messages = Array.from({ length: 6501 }, (_, i) => ({
		id: String(i),
		threadId: i % 2 ? "odd" : "even",
	}));
	const sizes: number[] = [];
	let active = 0;
	let peak = 0;
	const visible = { syncedByUserId: "owner" };
	const db = {
		emailMessage: {
			findMany: async (query: Prisma.EmailMessageFindManyArgs) => {
				expect(query.where).toMatchObject({
					AND: [visible],
					threadId: { in: ["odd", "even"] },
				});
				return messages;
			},
		},
		$queryRaw: async (sql: Prisma.Sql) => {
			const ids = sql.values[0] as string[];
			sizes.push(ids.length);
			peak = Math.max(peak, ++active);
			await Promise.resolve();
			active--;
			return ids.map((messageId) => ({ messageId, total: 1, previewIds: [] }));
		},
	} as unknown as Db;
	const groups = await threadAttachmentGroups(db, visible, ["odd", "even"]);
	expect(peak).toBe(2);
	expect(sizes).toEqual([2000, 2000, 1251, 1250]);
	expect(groups.byMessage.size).toBe(messages.length);
	expect(groups.byThread.get("odd")).toBe(3250);
	expect(groups.byThread.get("even")).toBe(3251);
});

test("an empty single-message search reads one bounded page and skips all detail lookups", async () => {
	const calls: Prisma.EmailMessageFindManyArgs[] = [];
	const db = {
		emailMessage: {
			findMany: async (args: Prisma.EmailMessageFindManyArgs) => {
				calls.push(args);
				return [];
			},
		},
	} as unknown as Db;
	const at = new Date("2026-12-11T08:00:00Z");
	const result = await listMailThreads(
		db,
		{
			folder: "all",
			q: "missing",
			keywordField: "subject",
			aggregate: false,
			limit: 50,
			cursor: `${at.toISOString()}|boundary`,
		},
		undefined,
	);
	expect(result).toEqual({
		threads: [],
		page: 1,
		total: null,
		pages: null,
		nextCursor: null,
	});
	expect(calls).toHaveLength(1);
	expect(calls[0]).toMatchObject({
		take: 51,
		orderBy: [{ sentAt: "desc" }, { id: "desc" }],
		where: {
			OR: [{ sentAt: { lt: at } }, { sentAt: at, id: { lt: "boundary" } }],
		},
	});
});

test("long conversations keep the first-page aggregate restricted to ranked threads", async () => {
	const threads = Array.from({ length: 20 }, (_, i) => `thread-${i}`);
	const groupQueries: Prisma.EmailMessageGroupByArgs[] = [];
	const db = {
		emailMessage: {
			findMany: async ({ where, take }: Prisma.EmailMessageFindManyArgs) => {
				const filter = where?.threadId;
				const excluded =
					typeof filter === "object" && Array.isArray(filter.notIn)
						? filter.notIn
						: [];
				return threads
					.filter((id) => !excluded.includes(id))
					.flatMap((threadId) => Array(20).fill({ threadId }))
					.slice(0, take);
			},
			groupBy: async (args: Prisma.EmailMessageGroupByArgs) => {
				groupQueries.push(args);
				return [];
			},
		},
	} as unknown as Db;
	const input = { folder: "all", limit: 5, mailOwnerIds: ["owner"] };
	const selection = await mailListSelection(db, input, "viewer");
	await mailListPage(db, input, selection);
	expect(groupQueries).toHaveLength(1);
	expect(groupQueries[0]?.where?.threadId).toEqual({ in: threads.slice(0, 6) });
	expect(groupQueries[0]?.where?.AND).toEqual(selection.visible.AND);
	const filtered = {
		...input,
		q: "a subject",
		keywordField: "subject" as const,
	};
	const search = await mailListSelection(db, filtered, "viewer");
	await mailListPage(db, filtered, search);
	expect(groupQueries[1]?.where?.thread).toEqual(search.threadFilters);
});
