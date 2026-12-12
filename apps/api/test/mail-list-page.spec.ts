import { expect, test } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import { listMailThreads, mailListSelection } from "../src/mail/mail-list";
import { mailListPage } from "../src/mail/mail-list-page";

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
