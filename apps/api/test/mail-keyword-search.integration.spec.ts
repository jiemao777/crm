import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import { threadListInput } from "../src/google/google.contracts";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw new Error(
		"Mail and Agent background work must be disabled for search tests.",
	);

const run = `mail-keyword-search-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const users = [actor, foreign];
const roleId = `${run}-reader`;
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new ConversationService(
	guarded,
	{} as never,
	new ActivityStampService(guarded),
);
const threads: string[] = [];
const needle = "SearchNeedleTarget";
const hiddenNeedle = "OnlyUnreadableMail";
const privateAttachmentNeedle = "UnreadableAttachmentFilenameOnly";
let actorAccount = "";
let foreignAccount = "";
let subjectThread = "";
let bodyThread = "";
let attachmentThread = "";
let senderThread = "";
let mixedThread = "";
let policy: { enabled: boolean; version: number } | null = null;
let createdWorkspace = false;

async function createMail(input: {
	threadId?: string;
	owner?: string;
	subject?: string;
	body?: string;
	fromName?: string;
	filename?: string;
}) {
	const owner = input.owner ?? actor;
	const stamp = new Date("2026-10-08T04:00:00Z");
	let threadId = input.threadId;
	if (!threadId) {
		threadId = (
			await db.emailThread.create({
				data: {
					rootMessageId: `${run}-${randomUUID()}@example.test`,
					firstMessageAt: stamp,
					lastMessageAt: stamp,
					messageCount: 1,
				},
			})
		).id;
		threads.push(threadId);
	}
	await db.emailMessage.create({
		data: {
			threadId,
			rfcMessageId: `${run}-${randomUUID()}@example.test`,
			syncedByUserId: owner,
			direction: "INBOUND",
			fromEmail: "buyer@example.test",
			fromName: input.fromName ?? "Buyer",
			recipients: [{ email: `${owner}@example.test`, kind: "to" }],
			subject: input.subject ?? "Ordinary quotation",
			body: input.body ?? "Ordinary body",
			snippet: "Visible preview",
			sentAt: stamp,
			syncs: {
				create: {
					userId: owner,
					mailboxAccountId: owner === actor ? actorAccount : foreignAccount,
					source: `imap:${owner}`,
					inbox: true,
				},
			},
			...(input.filename
				? {
						attachments: {
							create: {
								filename: input.filename,
								mimeType: "application/pdf",
								size: 3,
								content: new Uint8Array([1, 2, 3]),
							},
						},
					}
				: {}),
		},
	});
	return threadId;
}

async function search(
	input: Omit<Parameters<ConversationService["threads"]>[0], "folder"> = {},
) {
	const context = await access.requestContext(actor, "google.threads", false);
	if (!context) throw new Error("Search fixture requires real access scopes.");
	return withAccess(context, () =>
		service.threads({ folder: "all", ...input }, actor),
	);
}
const ids = (result: Awaited<ReturnType<typeof search>>) =>
	result.threads.map((thread) => thread.id).sort();

beforeAll(async () => {
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		createdWorkspace = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Search fixture",
				slug: "search-fixture",
				createdAt: new Date(),
			},
		});
	}
	policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: [{ resource: "mail", action: "read", scope: "own" }],
		},
	});
	for (const userId of users) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${userId}-member`,
				userId,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
		const account = await db.mailboxAccount.create({
			data: { userId, provider: "IMAP", email: `${userId}@example.test` },
		});
		if (userId === actor) actorAccount = account.id;
		else foreignAccount = account.id;
	}
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	subjectThread = await createMail({ subject: `${needle} quotation` });
	bodyThread = await createMail({ body: `${needle} in the body` });
	attachmentThread = await createMail({ filename: `${needle}.pdf` });
	senderThread = await createMail({ fromName: needle });
	mixedThread = await createMail({});
	await createMail({
		threadId: mixedThread,
		owner: foreign,
		subject: `${needle} ${hiddenNeedle}`,
		body: `${needle} ${hiddenNeedle}`,
		filename: `${needle}-${hiddenNeedle}-${privateAttachmentNeedle}.pdf`,
	});
});

afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (policy)
		await db.accessPolicy.update({ where: { id: WORKSPACE_ID }, data: policy });
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (
		createdWorkspace &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(
		await db.emailThread.count({
			where: { rootMessageId: { startsWith: run } },
		}),
	).toBe(0);
	expect(await db.user.count({ where: { id: { in: users } } })).toBe(0);
});

describe("keyword fields and attachment presence use readable messages", () => {
	it("preserves existing sender matches while all includes each observed keyword field", async () => {
		expect(ids(await search({ q: needle }))).toEqual(
			[subjectThread, bodyThread, senderThread, attachmentThread].sort(),
		);
		expect(ids(await search({ q: needle, keywordField: "all" }))).toEqual(
			[subjectThread, bodyThread, senderThread, attachmentThread].sort(),
		);
		expect(
			ids(await search({ q: needle.toLowerCase(), keywordField: "subject" })),
		).toEqual([subjectThread]);
		expect(
			ids(await search({ q: needle.toLowerCase(), keywordField: "body" })),
		).toEqual([bodyThread]);
		expect(
			ids(
				await search({ q: needle.toLowerCase(), keywordField: "attachment" }),
			),
		).toEqual([attachmentThread]);
	});
	it("all finds readable filenames and ignores a private filename in the same thread", async () => {
		for (const keywordField of [undefined, "all"] as const) {
			expect(ids(await search({ q: ".PDF", keywordField }))).toEqual([
				attachmentThread,
			]);
			expect(
				(await search({ q: privateAttachmentNeedle, keywordField })).threads,
			).toEqual([]);
		}
	});
	it("never matches private subject, body or attachment names from a mixed thread", async () => {
		for (const keywordField of [
			"all",
			"subject",
			"body",
			"attachment",
		] as const)
			expect((await search({ q: hiddenNeedle, keywordField })).threads).toEqual(
				[],
			);
		expect(ids(await search({ attachment: hiddenNeedle }))).toEqual([]);
	});
	it("filters no attachments without using a foreign message's attachment", async () => {
		expect(ids(await search({ attachmentFilter: "has" }))).toEqual([
			attachmentThread,
		]);
		expect(ids(await search({ attachmentFilter: "none" }))).toEqual(
			[subjectThread, bodyThread, senderThread, mixedThread].sort(),
		);
		expect(
			ids(
				await search({
					q: needle,
					keywordField: "body",
					attachmentFilter: "none",
				}),
			),
		).toEqual([bodyThread]);
		expect(
			(
				await search({
					q: needle,
					keywordField: "attachment",
					attachmentFilter: "none",
				})
			).threads,
		).toEqual([]);
	});
	it("preserves old true and false filters while an explicit three-state choice wins", async () => {
		expect(ids(await search({ hasAttachment: true }))).toEqual([
			attachmentThread,
		]);
		expect(ids(await search({ hasAttachment: false }))).toEqual(
			[...threads].sort(),
		);
		expect(
			ids(await search({ hasAttachment: true, attachmentFilter: "all" })),
		).toEqual([...threads].sort());
		expect(
			ids(await search({ hasAttachment: true, attachmentFilter: "none" })),
		).toEqual([subjectThread, bodyThread, senderThread, mixedThread].sort());
	});
	it("validates keyword and attachment enums at the API contract", () => {
		expect(
			threadListInput.safeParse({ keywordField: "recipients" }).success,
		).toBe(false);
		expect(
			threadListInput.safeParse({ attachmentFilter: "false" }).success,
		).toBe(false);
		expect(
			threadListInput.parse({
				keywordField: "attachment",
				attachmentFilter: "none",
			}),
		).toMatchObject({ keywordField: "attachment", attachmentFilter: "none" });
	});
});
