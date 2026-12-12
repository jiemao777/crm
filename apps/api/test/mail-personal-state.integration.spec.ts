import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { listMailThreads, type MailListInput } from "../src/mail/mail-list";
import { personalMailWhere } from "../src/mail/mail-personal-state";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

const actor = "personal-state-reader";
const other = "personal-state-other";
const scoped = accessDatabase(db);
const readList = async (input: MailListInput) => {
	const access = await new AccessService(scoped).requestContext(
		actor,
		"google.threads",
		false,
	);
	if (!access) throw new Error("Scoped mail access is required");
	return withAccess(access, () => listMailThreads(scoped, input, actor));
};
const at = new Date("2026-11-16T00:00:00Z");
const states = [
	"active",
	"trash",
	"read",
	"unread",
	"starred",
	"unstarred",
	"archived",
	"unarchived",
] as const;
type Flags = { isRead: boolean; starred: boolean; deletedAt: Date | null };
const fixtures: {
	id: string;
	effective: Flags;
	archived: boolean;
}[] = [];
const flags = (value: number): Flags => ({
	isRead: (value & 1) !== 0,
	starred: (value & 2) !== 0,
	deletedAt: (value & 4) !== 0 ? at : null,
});

beforeAll(async () => {
	await db.user.createMany({
		data: [actor, other].map((id) => ({
			id,
			name: id,
			email: `${id}@test.invalid`,
		})),
	});
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Personal state",
			slug: "personal-state",
			createdAt: at,
		},
	});
	await db.member.create({
		data: {
			id: actor,
			userId: actor,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: at,
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "personal-reader",
			name: "Personal reader",
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "contact", action: "read", scope: "own" },
			],
		},
	});
	await db.accessMember.create({
		data: { userId: actor, roleIds: ["personal-reader"] },
	});
	for (let base = 0; base < 8; base++) {
		for (let override = -1; override < 16; override++) {
			const id = `personal-${base}-${override}`;
			const archived = override >= 8;
			fixtures.push({
				id,
				effective: flags(override < 0 ? base : override),
				archived,
			});
			await db.emailThread.create({
				data: {
					id,
					rootMessageId: `${id}@test.invalid`,
					firstMessageAt: at,
					lastMessageAt: at,
					messages: {
						create: {
							id,
							rfcMessageId: `${id}@test.invalid`,
							fromEmail: "sender@test.invalid",
							recipients: [],
							direction: "INBOUND",
							syncedByUserId: actor,
							sentAt: at,
							...flags(base),
							personalStates: {
								create: [
									{ userId: other, ...flags(7 - base), archivedAt: at },
									...(override < 0
										? []
										: [
												{
													userId: actor,
													...flags(override),
													archivedAt: archived ? at : null,
												},
											]),
								],
							},
						},
					},
				},
			});
		}
	}
});

for (const state of states) {
	test(`personal ${state} respects overrides, fallback and other users`, async () => {
		const expected = fixtures
			.filter(({ effective, archived }) => {
				switch (state) {
					case "active":
						return effective.deletedAt === null;
					case "trash":
						return effective.deletedAt !== null;
					case "read":
						return effective.isRead;
					case "unread":
						return !effective.isRead;
					case "starred":
						return effective.starred;
					case "unstarred":
						return !effective.starred;
					case "archived":
						return archived;
					case "unarchived":
						return !archived;
				}
				return false;
			})
			.map(({ id }) => id)
			.sort();
		const actual = await db.emailMessage.findMany({
			where: personalMailWhere(actor, state),
			select: { id: true },
		});
		expect(actual.map(({ id }) => id).sort()).toEqual(expected);
		expect(
			await db.emailMessage.count({
				where: personalMailWhere(undefined, state),
			}),
		).toBe(0);
	});
}

test("mail pagination clamps overflow pages and keeps cursor boundaries", async () => {
	for (const aggregate of [true, false]) {
		const input = { folder: "all", aggregate, page: 1, limit: 10 };
		const first = await readList(input);
		const last = await readList({ ...input, page: first.pages ?? 1 });
		const overflow = await readList({ ...input, page: 10000 });
		expect(overflow).toEqual(last);
		expect(first.total).toBe(
			fixtures.filter((row) => row.effective.deletedAt === null).length,
		);
		expect(first.threads).toHaveLength(10);
		const next = await readList({
			folder: "all",
			aggregate,
			limit: 10,
			cursor: first.nextCursor ?? undefined,
		});
		expect(next.threads).toHaveLength(10);
		expect(
			next.threads.some((row) =>
				first.threads.some((previous) => previous.rowKey === row.rowKey),
			),
		).toBe(false);
		const empty = await readList({
			...input,
			page: 10000,
			q: "does-not-exist-in-fixture",
			keywordField: "subject",
		});
		expect(empty.total).toBe(0);
		expect(empty.page).toBe(1);
		expect(empty.threads).toEqual([]);
	}
});

test("first-page ranking matches aggregate order with repeated and hidden messages", async () => {
	const subject = "performance-page-order";
	const expected = [] as { id: string; sentAt: number }[];
	for (let index = 0; index < 12; index++) {
		const id = `rank-${String(index).padStart(2, "0")}`;
		const sentAt = at.getTime() + (index % 4) * 60_000;
		expected.push({ id, sentAt });
		await db.emailThread.create({
			data: {
				id,
				rootMessageId: `${id}@test.invalid`,
				firstMessageAt: at,
				lastMessageAt: new Date(sentAt + 86_400_000),
				messages: {
					create: Array.from({ length: 26 }, (_, position) => ({
						id: `${id}-${position}`,
						rfcMessageId: `${id}-${position}@test.invalid`,
						fromEmail: "sender@test.invalid",
						recipients: [],
						subject,
						direction: "INBOUND",
						syncedByUserId: position === 25 ? other : actor,
						sentAt: new Date(
							position === 25 ? sentAt + 86_400_000 : sentAt - position * 1000,
						),
					})),
				},
			},
		});
	}
	expected.sort((a, b) => b.sentAt - a.sentAt || b.id.localeCompare(a.id));
	for (const limit of [1, 5]) {
		const result = await readList({
			folder: "all",
			page: 1,
			limit,
			q: subject,
			keywordField: "subject",
		});
		expect(result.total).toBe(12);
		expect(result.threads.map((row) => row.id)).toEqual(
			expected.slice(0, limit).map((row) => row.id),
		);
		expect(
			result.threads.every(
				(row) => row.messageCount === 25 && row.latest.syncedByUserId === actor,
			),
		).toBe(true);
		const second = await readList({
			folder: "all",
			page: 2,
			limit,
			q: subject,
			keywordField: "subject",
		});
		expect(second.threads.map((row) => row.id)).toEqual(
			expected.slice(limit, limit * 2).map((row) => row.id),
		);
	}
});

test("page attachment and unread totals exclude hidden and personally deleted messages", async () => {
	const id = "page-detail-counts";
	await db.emailThread.create({
		data: {
			id,
			rootMessageId: `${id}@test.invalid`,
			firstMessageAt: at,
			lastMessageAt: new Date(at.getTime() + 3000),
			messages: {
				create: [0, 1, 2, 3].map((index) => ({
					id: `${id}-${index}`,
					rfcMessageId: `${id}-${index}@test.invalid`,
					fromEmail: "sender@test.invalid",
					recipients: [],
					subject: id,
					direction: "INBOUND",
					syncedByUserId: index === 2 ? other : actor,
					sentAt: new Date(at.getTime() + index * 1000),
					isRead: false,
					starred: true,
					personalStates:
						index === 2
							? undefined
							: {
									create: {
										userId: actor,
										isRead: true,
										starred: false,
										deletedAt: index === 3 ? at : null,
									},
								},
					attachments: {
						create: Array.from({ length: index + 2 }, (_, attachment) => ({
							filename: `${index}-${attachment}.txt`,
							mimeType: "text/plain",
						})),
					},
				})),
			},
		},
	});
	const input = {
		folder: "all",
		page: 1,
		limit: 100,
		q: id,
		keywordField: "subject" as const,
	};
	const aggregate = await readList(input);
	expect(aggregate.total).toBe(1);
	expect(aggregate.threads[0]).toMatchObject({
		messageCount: 2,
		attachmentCount: 5,
		unread: false,
		starred: false,
		latest: { id: `${id}-1`, _count: { attachments: 3 } },
	});
	const individual = await readList({ ...input, aggregate: false });
	expect(individual.total).toBe(2);
	expect(
		individual.threads.map((row) => ({
			id: row.latest.id,
			count: row.attachmentCount,
			unread: row.unread,
			latestCount: row.latest._count.attachments,
		})),
	).toEqual([
		{ id: `${id}-1`, count: 3, latestCount: 3, unread: false },
		{ id: `${id}-0`, count: 2, latestCount: 2, unread: false },
	]);
});

test("inline images referenced by the body are not counted as attachments", async () => {
	const id = "inline-image-counts";
	const file = (filename: string, contentId?: string) => ({
		filename,
		mimeType: "image/png",
		contentId,
	});
	const bodies = [
		{
			bodyHtml:
				'<p>Ünï</p><img src="CID:Logo@Mail"><img src="cid:second@mail">',
			files: [
				file("logo.png", "<logo@mail>"),
				file("second.png", "SECOND@mail"),
				file("unused.png", "<unused@mail>"),
				file("quote.pdf"),
			],
		},
		{ bodyHtml: null, files: [file("no-body.png", "<logo@mail>")] },
	];
	await db.emailThread.create({
		data: {
			id,
			rootMessageId: `${id}@test.invalid`,
			firstMessageAt: at,
			lastMessageAt: new Date(at.getTime() + 1000),
			messages: {
				create: bodies.map(({ bodyHtml, files }, index) => ({
					id: `${id}-${index}`,
					rfcMessageId: `${id}-${index}@test.invalid`,
					fromEmail: "sender@test.invalid",
					recipients: [],
					subject: id,
					direction: "INBOUND",
					syncedByUserId: actor,
					sentAt: new Date(at.getTime() - index * 1000),
					bodyHtml,
					attachments: { create: files },
				})),
			},
		},
	});
	const input = {
		folder: "all",
		page: 1,
		limit: 100,
		q: id,
		keywordField: "subject" as const,
	};
	const aggregate = await readList(input);
	expect(aggregate.threads[0]?.attachmentCount).toBe(3);
	expect(
		aggregate.threads[0]?.latest.attachments.map((row) => row.filename).sort(),
	).toEqual(["quote.pdf", "unused.png"]);
	const individual = await readList({ ...input, aggregate: false });
	expect(individual.threads.map((row) => row.attachmentCount)).toEqual([2, 1]);
});

test("attachment previews skip inline images before applying the five-file limit", async () => {
	const id = "many-inline-images";
	const logos = Array.from({ length: 25 }, (_, n) => `logo-${n}@mail`);
	const files = Array.from({ length: 7 }, (_, n) => `quote-${n}.pdf`);
	await db.emailThread.create({
		data: {
			id,
			rootMessageId: id,
			firstMessageAt: at,
			lastMessageAt: at,
			messages: {
				create: {
					id,
					rfcMessageId: id,
					fromEmail: "sender@test.invalid",
					recipients: [],
					subject: id,
					direction: "INBOUND",
					syncedByUserId: actor,
					sentAt: at,
					bodyHtml: logos.map((cid) => `<img src="cid:${cid}">`).join(""),
					attachments: {
						create: [
							...logos.map((contentId) => ({
								contentId,
								filename: "logo.png",
								createdAt: at,
							})),
							...files.map((filename, i) => ({
								id: `preview-${i}`,
								size: i + 1,
								filename,
								createdAt: new Date(at.getTime() + Math.floor(i / 2) + 1),
							})),
						],
					},
				},
			},
		},
	});
	for (const aggregate of [false, true]) {
		const result = await readList({
			folder: "all",
			aggregate,
			q: id,
			keywordField: "subject",
		});
		expect(result.threads[0]?.attachmentCount).toBe(7);
		expect(result.threads[0]?.latest.attachments).toEqual(
			files
				.slice(0, 5)
				.map((filename, i) => ({ id: `preview-${i}`, filename, size: i + 1 })),
		);
	}
});

afterAll(async () => {
	await db.$disconnect();
});
