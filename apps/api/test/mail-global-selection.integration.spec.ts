import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import {
	mailSelectionInput,
	threadListInput,
} from "../src/google/google.contracts";
import { preferenceStore } from "../src/mail-settings/mail-settings.contracts";
import {
	MailWorkService,
	pendingListInput,
} from "../src/mail-work/mail-work.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const prefix = `global-selection-${randomUUID()}`;
const actor = `${prefix}-actor`,
	foreign = `${prefix}-foreign`;
const guarded = accessDatabase(db);
const service = new ConversationService(
	guarded,
	{} as never,
	new ActivityStampService(guarded),
);
const work = new MailWorkService(guarded);
const threads: string[] = [];
const messages: string[] = [];
let sibling = "",
	foreignMessage = "";
async function request<T>(
	path: string,
	mutation: boolean,
	run: () => Promise<T>,
) {
	const context = await new AccessService(db).requestContext(
		actor,
		path,
		mutation,
	);
	if (!context) throw Error("Missing context");
	return withAccess(context, run);
}
const search = (input: object) =>
	request("google.threads", false, () =>
		service.threads(
			threadListInput.parse({ folder: "all", q: prefix, ...input }),
			actor,
		),
	);
const selection = (input: object = {}) =>
	request("google.mailSelection", false, () =>
		service.selection(
			mailSelectionInput.parse({
				folder: "all",
				q: prefix,
				aggregate: false,
				...input,
			}),
			actor,
		),
	);

beforeAll(async () => {
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	for (const id of [actor, foreign]) {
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
	for (let i = 0; i < 103; i++) {
		const own = i < 102;
		const row = await db.emailThread.create({
			data: {
				rootMessageId: `${prefix}-${i}`,
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messages: {
					create: {
						rfcMessageId: `${prefix}-${i}`,
						subject: `${prefix} ${i}`,
						body: "Search body",
						direction: "INBOUND",
						fromEmail: "buyer@example.test",
						recipients: [],
						sentAt: new Date(),
						isRead: false,
						syncedByUserId: own ? actor : foreign,
					},
				},
				work: {
					create: { ownerId: own ? actor : foreign, status: "NEEDS_REPLY" },
				},
			},
			include: { messages: { select: { id: true } } },
		});
		threads.push(row.id);
		if (own) messages.push(row.messages[0]!.id);
		else foreignMessage = row.messages[0]!.id;
	}
	const extra = await db.emailMessage.create({
		data: {
			threadId: threads[0]!,
			rfcMessageId: `${prefix}-sibling`,
			subject: "Unrelated sibling",
			body: "No match",
			direction: "INBOUND",
			fromEmail: "other@example.test",
			recipients: [],
			sentAt: new Date(),
			isRead: true,
			syncedByUserId: actor,
		},
	});
	sibling = extra.id;
	await db.mailPersonalState.create({
		data: {
			userId: actor,
			messageId: messages[0]!,
			isRead: false,
			starred: false,
			pinned: true,
		},
	});
});
afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.user.deleteMany({ where: { id: { in: [actor, foreign] } } });
	await db.$disconnect();
});

test("paged ungrouped results and full selection use the same scope without truncating", async () => {
	const first = await search({ aggregate: false, page: 1, limit: 100 });
	const second = await search({ aggregate: false, page: 2, limit: 100 });
	expect(first.total).toBe(102);
	expect(first.pages).toBe(2);
	expect(first.threads).toHaveLength(100);
	expect(second.threads).toHaveLength(2);
	expect(
		new Set([...first.threads, ...second.threads].map((row) => row.rowKey))
			.size,
	).toBe(102);
	const all = await selection();
	expect(all.count).toBe(102);
	expect(all.messageIds).toHaveLength(102);
	expect(all.messageIds).not.toContain(sibling);
	expect(all.messageIds).not.toContain(foreignMessage);
	const withVersions = await selection({ includePendingItems: true });
	expect(withVersions.pendingItems).toHaveLength(102);
	expect(withVersions.pendingItems).toContainEqual({
		threadId: threads[0]!,
		version: 0,
	});
});
test("aggregation includes a readable conversation while single-message search stays exact", async () => {
	const grouped = await search({ aggregate: true, page: 1 });
	expect(grouped.total).toBe(102);
	const all = await selection({ aggregate: true, includePendingItems: true });
	expect(all.rowIds).toHaveLength(102);
	expect(all.messageIds).toHaveLength(103);
	expect(all.pendingItems).toHaveLength(102);
	const pinned = await search({
		aggregate: false,
		page: 1,
		pinState: "pinned",
	});
	expect(pinned.total).toBe(1);
	expect(pinned.threads[0]?.rowKey).toBe(messages[0]);
	const read = await search({
		aggregate: false,
		page: 1,
		q: undefined,
		readState: "read",
	});
	expect(read.threads.map((row) => row.rowKey)).toContain(sibling);
});
test("bulk state applies beyond page one and undo restores every selected mail without changing siblings", async () => {
	const all = await selection();
	const result = await request("google.bulkMessageState", true, () =>
		service.bulkMessageState(
			{ messageIds: all.messageIds, action: "read" },
			actor,
		),
	);
	expect(result.updated).toBe(102);
	expect(
		await db.mailPersonalState.count({
			where: { userId: actor, messageId: { in: messages }, isRead: true },
		}),
	).toBe(102);
	expect(
		await db.mailPersonalState.count({
			where: { userId: actor, messageId: sibling },
		}),
	).toBe(0);
	expect(result.undoToken).toBeTruthy();
	await request("google.undoMailState", true, () =>
		service.undoThreadState(result.undoToken!, actor),
	);
	expect(
		await db.mailPersonalState.count({
			where: { userId: actor, messageId: { in: messages }, isRead: false },
		}),
	).toBe(102);
});
test("bulk state validates every message before writing", async () => {
	await expect(
		request("google.bulkMessageState", true, () =>
			service.bulkMessageState(
				{ messageIds: [messages[0]!, foreignMessage], action: "star" },
				actor,
			),
		),
	).rejects.toThrow();
	expect(
		await db.mailPersonalState.count({
			where: { userId: actor, starred: true },
		}),
	).toBe(0);
	await expect(selection({ rowIds: [foreignMessage] })).rejects.toThrow();
});
test("pending cross-page selection preserves optimistic versions and completes all rows", async () => {
	const input = pendingListInput.parse({ search: prefix });
	const all = await request("mailWork.pendingSelection", false, () =>
		work.pendingList(input, actor, true),
	);
	expect(all.total).toBe(102);
	expect(all.rows).toHaveLength(102);
	const result = await request("mailWork.changePending", true, () =>
		work.changePending(
			{
				action: "done",
				items: all.rows.map((row) => ({
					threadId: row.threadId,
					expectedVersion: row.version,
				})),
			},
			actor,
		),
	);
	expect(result.changed).toBe(102);
	const completed = await request("mailWork.pendingSelection", false, () =>
		work.pendingList({ ...input, view: "done" }, actor, true),
	);
	expect(completed.total).toBe(102);
});
test("old saved preferences receive display defaults without discarding other settings", () => {
	const { aggregateMail, showMailSummary, showMailAttachments, ...old } =
		defaultMailPreferences();
	const parsed = preferenceStore.parse({
		defaults: { ...old, pageSize: 100 },
		accounts: {},
	});
	expect(parsed.defaults.pageSize).toBe(100);
	expect(parsed.defaults.aggregateMail).toBe(true);
	expect(parsed.defaults.showMailSummary).toBe(true);
	expect(parsed.defaults.showMailAttachments).toBe(false);
});
