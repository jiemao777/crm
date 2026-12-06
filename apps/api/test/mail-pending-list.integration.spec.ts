import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
import {
	MailWorkService,
	pendingListInput,
} from "../src/mail-work/mail-work.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const prefix = `pending-${randomUUID()}`;
const actor = `${prefix}-actor`;
const other = `${prefix}-other`;
const viewer = `${prefix}-viewer`;
const service = new MailWorkService(scopedDatabase(db, currentAccess));
const threads: string[] = [];
const ids: Record<string, string> = {};
function fixtureId(key: string) {
	const value = ids[key];
	if (!value) throw Error(`Missing fixture: ${key}`);
	return value;
}
let companyId = "";
async function request<T>(
	userId: string,
	path: string,
	mutation: boolean,
	operation: () => Promise<T>,
) {
	const access = await new AccessService(db).requestContext(
		userId,
		path,
		mutation,
	);
	if (!access) throw Error("Missing access context");
	return withAccess(access, operation);
}
const list = (view: "needs" | "scheduled" | "done", extra = {}) =>
	request(actor, "mailWork.pendingList", false, () =>
		service.pendingList(pendingListInput.parse({ view, ...extra }), actor),
	);
const change = (
	items: { threadId: string; expectedVersion: number | null }[],
	action: "done" | "schedule",
	at?: string,
) =>
	request(actor, "mailWork.changePending", true, () =>
		service.changePending({ items, action, at }, actor),
	);
beforeAll(async () => {
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	for (const id of [actor, other, viewer]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test`, emailVerified: true },
		});
		await ensureWorkspaceMembership(id);
	}
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: actor },
		},
		data: { role: "owner" },
	});
	await db.accessRole.create({
		data: {
			id: prefix,
			name: prefix,
			grants: [{ resource: "mail", action: "read", scope: "own" }],
		},
	});
	await db.accessMember.create({ data: { userId: viewer, roleIds: [prefix] } });
	companyId = (
		await db.company.create({ data: { name: prefix, ownerId: actor } })
	).id;
	for (const key of [
		"due",
		"future",
		"followup",
		"plain",
		"done",
		"foreign",
		"hidden",
		"trash",
		"legacy-trash",
		...Array.from({ length: 51 }, (_, index) => `page-${index}`),
	]) {
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: `${prefix}-${key}`,
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				...(key === "due" ? { companyId } : {}),
				messages: {
					create: {
						rfcMessageId: `${prefix}-${key}`,
						direction: "INBOUND",
						fromEmail: `${key}@example.test`,
						recipients: [],
						body: "Synthetic pending fixture",
						subject: `${prefix}-${key}`,
						sentAt: new Date(),
						syncedByUserId: key === "hidden" ? other : actor,
						deletedAt: key === "legacy-trash" ? new Date() : null,
					},
				},
				work: {
					create: {
						ownerId: key === "foreign" ? other : actor,
						status:
							key === "done" || key.startsWith("page-")
								? "DONE"
								: key === "followup"
									? "WAITING"
									: "NEEDS_REPLY",
						snoozedUntil:
							key === "future"
								? new Date(Date.now() + 86400000)
								: key === "due"
									? new Date(Date.now() - 1000)
									: null,
						followUpAt:
							key === "followup" ? new Date(Date.now() + 86400000) : null,
					},
				},
			},
		});
		ids[key] = thread.id;
		threads.push(thread.id);
		if (key === "trash") {
			const message = await db.emailMessage.findFirstOrThrow({
				where: { threadId: thread.id },
			});
			await db.mailPersonalState.create({
				data: {
					userId: actor,
					messageId: message.id,
					isRead: false,
					starred: false,
					deletedAt: new Date(),
				},
			});
		}
	}
});
afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.company.deleteMany({ where: { id: companyId } });
	await db.accessMember.deleteMany({
		where: { userId: { in: [actor, other, viewer] } },
	});
	await db.user.deleteMany({ where: { id: { in: [actor, other, viewer] } } });
	await db.accessRole.deleteMany({ where: { id: prefix } });
	await db.$disconnect();
});
test("three tabs partition owned readable active work, including null reminder dates", async () => {
	const needs = await list("needs");
	expect(needs.rows.map((row) => row.threadId).sort()).toEqual(
		[fixtureId("due"), fixtureId("plain")].sort(),
	);
	expect(needs.counts).toEqual({ needs: 2, scheduled: 2, done: 52 });
	const scheduled = await list("scheduled");
	expect(scheduled.rows.map((row) => row.threadId).sort()).toEqual(
		[fixtureId("future"), fixtureId("followup")].sort(),
	);
	expect(
		scheduled.rows.find((row) => row.threadId === ids.followup)?.status,
	).toBe("WAITING");
});
test("pending aggregates apply the same read scope as the list", async () => {
	const result = await request(actor, "mailWork.pendingList", false, () => {
		const context = currentAccess();
		if (!context) throw Error("Missing access context");
		return withAccess(
			{
				...context,
				readScopes: { MailWork: { threadId: fixtureId("plain") } },
			},
			() =>
				service.pendingList(pendingListInput.parse({ view: "needs" }), actor),
		);
	});
	expect(result.counts).toEqual({ needs: 1, scheduled: 0, done: 0 });
	expect(result.total).toBe(1);
	expect(result.rows.map(({ threadId }) => threadId)).toEqual([
		fixtureId("plain"),
	]);
});

test("customer filter and search update page totals without changing tab totals", async () => {
	const filtered = await list("needs", { customersOnly: true });
	expect(filtered.total).toBe(1);
	expect(filtered.rows[0]?.threadId).toBe(ids.due);
	expect(filtered.counts.needs).toBe(2);
	expect(
		(await list("needs", { search: "PLAIN@example.test" })).rows[0]?.threadId,
	).toBe(ids.plain);
	expect((await list("scheduled", { customersOnly: true })).total).toBe(0);
});
test("mailbox scopes rows, previews, search, status counts and selection", async () => {
	const [legacy, second, privateAccount] = await Promise.all(
		[
			{
				userId: actor,
				email: `first-${prefix}@example.test`,
				provider: "ZOHO" as const,
				legacyDefault: true,
			},
			{
				userId: actor,
				email: `second-${prefix}@example.test`,
				provider: "IMAP" as const,
			},
			{
				userId: other,
				email: `private-${prefix}@example.test`,
				provider: "IMAP" as const,
			},
		].map((data) => db.mailboxAccount.create({ data })),
	);
	if (!legacy || !second || !privateAccount)
		throw new Error("Missing test mailboxes");
	const due = await db.emailMessage.findFirstOrThrow({
		where: { threadId: fixtureId("due") },
	});
	const alternative = await db.emailMessage.create({
		data: {
			threadId: due.threadId,
			rfcMessageId: `${prefix}-second-mailbox`,
			direction: "INBOUND",
			fromEmail: "second-only@example.test",
			recipients: [],
			subject: "second mailbox only",
			sentAt: new Date(due.sentAt.getTime() + 1000),
			syncedByUserId: actor,
			syncs: {
				create: { userId: actor, mailboxAccountId: second.id, source: "imap" },
			},
		},
	});
	const fixtures = ["due", "plain", "future", "done", "trash"];
	try {
		for (const key of fixtures) {
			const message = await db.emailMessage.findFirstOrThrow({
				where: { threadId: fixtureId(key), id: { not: alternative.id } },
			});
			await db.emailMessageSync.create({
				data: {
					userId: actor,
					messageId: message.id,
					source: key === "due" ? "zoho" : prefix,
					mailboxAccountId:
						key === "due" ? null : key === "future" ? legacy.id : second.id,
				},
			});
		}
		const first = await list("needs", { mailboxAccountId: legacy.id });
		expect(first.counts).toEqual({ needs: 1, scheduled: 1, done: 0 });
		expect(first.rows.map((row) => row.message.id)).toEqual([due.id]);
		expect(
			(
				await list("needs", {
					mailboxAccountId: legacy.id,
					search: "second mailbox only",
				})
			).total,
		).toBe(0);
		const selected = await request(
			actor,
			"mailWork.pendingSelection",
			false,
			() =>
				service.pendingList(
					pendingListInput.parse({ mailboxAccountId: second.id }),
					actor,
					true,
				),
		);
		expect(selected.counts).toEqual({ needs: 2, scheduled: 0, done: 1 });
		expect(selected.rows.map((row) => row.threadId).sort()).toEqual(
			[fixtureId("due"), fixtureId("plain")].sort(),
		);
		expect(
			selected.rows.find((row) => row.threadId === due.threadId)?.message.id,
		).toBe(alternative.id);
		await expect(
			list("needs", { mailboxAccountId: privateAccount.id }),
		).rejects.toThrow();
		expect((await list("needs")).total).toBe(2);
	} finally {
		await db.emailMessage.delete({ where: { id: alternative.id } });
		await db.emailMessageSync.deleteMany({
			where: {
				userId: actor,
				message: { threadId: { in: fixtures.map(fixtureId) } },
				source: { in: ["zoho", prefix] },
			},
		});
		await db.mailboxAccount.deleteMany({
			where: { id: { in: [legacy.id, second.id, privateAccount.id] } },
		});
	}
});
test("pagination returns stable disjoint pages and clamps pages after removals", async () => {
	const first = await list("done");
	const second = await list("done", { page: 2 });
	expect(first.rows).toHaveLength(50);
	expect(second.rows).toHaveLength(2);
	expect(
		new Set([...first.rows, ...second.rows].map((row) => row.threadId)).size,
	).toBe(52);
	expect((await list("done", { page: 999 })).page).toBe(2);
});
test("batch completion is atomic on stale versions and unreadable conversations", async () => {
	const items = [fixtureId("due"), fixtureId("plain")]
		.sort()
		.map((threadId) => ({ threadId, expectedVersion: 0 }));
	await expect(
		change(
			items.map((item, index) => ({
				...item,
				expectedVersion: index === 1 ? 99 : 0,
			})),
			"done",
		),
	).rejects.toThrow();
	expect(
		await db.mailWork.count({
			where: {
				threadId: { in: [fixtureId("due"), fixtureId("plain")] },
				status: "NEEDS_REPLY",
				version: 0,
			},
		}),
	).toBe(2);
	await expect(
		change([{ threadId: fixtureId("hidden"), expectedVersion: 0 }], "done"),
	).rejects.toThrow();
	await expect(
		request(viewer, "mailWork.changePending", true, () =>
			service.changePending({ items, action: "done" }, viewer),
		),
	).rejects.toThrow();
	await change(items, "done");
	expect((await list("needs")).total).toBe(0);
	expect((await list("done")).total).toBe(54);
});
test("rescheduling completed work and passing the deadline move between tabs", async () => {
	await change(
		[{ threadId: fixtureId("due"), expectedVersion: 1 }],
		"schedule",
		new Date(Date.now() + 60000).toISOString(),
	);
	expect(
		(await list("scheduled")).rows.some((row) => row.threadId === ids.due),
	).toBe(true);
	await db.mailWork.update({
		where: { threadId: fixtureId("due") },
		data: { snoozedUntil: new Date(Date.now() - 1) },
	});
	expect((await list("needs")).rows[0]?.threadId).toBe(ids.due);
	await change(
		[{ threadId: fixtureId("followup"), expectedVersion: 0 }],
		"schedule",
		new Date(Date.now() + 60000).toISOString(),
	);
	expect(
		(
			await db.mailWork.findUniqueOrThrow({
				where: { threadId: fixtureId("followup") },
			})
		).status,
	).toBe("WAITING");
	await expect(
		change(
			[{ threadId: fixtureId("due"), expectedVersion: 2 }],
			"schedule",
			new Date(Date.now() - 1000).toISOString(),
		),
	).rejects.toThrow();
});
test("batch scheduling can enroll a new conversation together with existing work", async () => {
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${prefix}-unenrolled`,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
			messages: {
				create: {
					rfcMessageId: `${prefix}-unenrolled`,
					direction: "INBOUND",
					fromEmail: "new@example.test",
					recipients: [],
					sentAt: new Date(),
					syncedByUserId: actor,
				},
			},
		},
	});
	threads.push(thread.id);
	const fresh = { threadId: thread.id, expectedVersion: null };
	const waiting = await db.mailWork.findUniqueOrThrow({
		where: { threadId: fixtureId("followup") },
	});
	const at = new Date(Date.now() + 86400000).toISOString();
	await expect(
		change(
			[
				fresh,
				{ threadId: waiting.threadId, expectedVersion: waiting.version + 1 },
			],
			"schedule",
			at,
		),
	).rejects.toThrow();
	expect(
		await db.mailWork.findUnique({ where: { threadId: thread.id } }),
	).toBeNull();
	await change(
		[fresh, { threadId: waiting.threadId, expectedVersion: waiting.version }],
		"schedule",
		at,
	);
	const scheduled = await db.mailWork.findMany({
		where: { threadId: { in: [thread.id, waiting.threadId] } },
	});
	expect(scheduled.map((row) => row.snoozedUntil?.toISOString())).toEqual([
		at,
		at,
	]);
	expect(
		scheduled.find((row) => row.threadId === waiting.threadId)?.status,
	).toBe("WAITING");
	await expect(change([fresh], "schedule", at)).rejects.toThrow();
});
