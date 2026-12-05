import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { NotFoundException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { changeMailboxPermissions } from "../src/access/mailbox-permission-lifecycle";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import { GmailSyncService } from "../src/google/gmail-sync.service";
import { threadListInput } from "../src/google/google.contracts";
import { SyncStateService } from "../src/google/sync-state.service";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
import { persistMailReplyReference } from "../src/mail/mail-reply-reference";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(database.pathname)
)
	throw new Error("Owned temporary advanced mail search database required.");
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw new Error("Mail and Agent background work must be disabled.");

const run = `mail-advanced-search-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const users = [actor, foreign];
const roleId = `${run}-reader`;
const mainAccount = `${run}-main`;
const secondAccount = `${run}-second`;
const foreignAccount = `${run}-foreign-account`;
const legacyAccount = `${run}-legacy`;
const gmailAccount = `${run}-gmail`;
const googleIdentity = `${run}-google`;
const labelA = `${run}-label-a`;
const labelB = `${run}-label-b`;
const foreignLabel = `${run}-label-foreign`;
const alphaFolder = `${run}-alpha`;
const betaFolder = `${run}-beta`;
const secondInbox = `${run}-second-inbox`;
const secondSent = `${run}-second-sent`;
const secretFolder = `${run}-secret-folder`;
const secretPath = "ForeignPrivateSecretFolder";
const stamp = new Date("2026-10-08T04:00:00Z");
const needle = "AdvancedSearchNeedle";
const from = "seller@example.test";
const to = "buyer@example.test";
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new ConversationService(
	guarded,
	{} as never,
	new ActivityStampService(guarded),
);
const fixture: Record<string, { threadId: string; messageId: string }> = {};
let beforePolicy: Prisma.AccessPolicyGetPayload<object> | null = null;
let capturedPolicy = false;
let createdWorkspace = false;

function fixtureMail(key: string) {
	const value = fixture[key];
	if (!value) throw new Error("Required synthetic mail missing.");
	return value;
}

async function mail(
	key: string,
	input: {
		threadId?: string;
		inReplyTo?: string;
		autoResponse?: boolean;
		owner?: string;
		accountId?: string | null;
		from?: string;
		to?: string;
		kind?: "to" | "cc";
		q?: string;
		at?: Date;
		labels?: string[];
		filename?: string;
		inbox?: boolean;
		folderId?: string;
		direction?: "INBOUND" | "OUTBOUND";
		source?: string;
	} = {},
) {
	const owner = input.owner ?? actor;
	const accountId =
		input.accountId === undefined
			? owner === actor
				? mainAccount
				: foreignAccount
			: input.accountId;
	const at = input.at ?? stamp;
	const threadId =
		input.threadId ??
		(
			await db.emailThread.create({
				data: {
					rootMessageId: `${run}-${key}@example.test`,
					firstMessageAt: at,
					lastMessageAt: at,
					messageCount: 1,
				},
			})
		).id;
	const message = await db.emailMessage.create({
		data: {
			threadId,
			rfcMessageId: `${run}-${key}@example.test`,
			syncedByUserId: owner,
			direction: input.direction ?? "INBOUND",
			inReplyToRfcMessageId: input.inReplyTo,
			autoResponse: input.autoResponse ?? false,
			fromEmail: input.from ?? from,
			recipients: [{ email: input.to ?? to, kind: input.kind ?? "to" }],
			subject: input.q ?? needle,
			body: input.q ?? needle,
			snippet: "Synthetic advanced mail search fixture",
			sentAt: at,
			syncs: {
				create: {
					userId: owner,
					mailboxAccountId: accountId,
					source: input.source ?? `imap:${accountId ?? owner}`,
					inbox: input.inbox ?? true,
					folderId: input.folderId,
				},
			},
			...(input.labels?.length
				? {
						personalLabels: {
							create: input.labels.map((labelId) => ({
								userId: actor,
								labelId,
							})),
						},
					}
				: {}),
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
		select: { id: true },
	});
	const result = { threadId, messageId: message.id };
	fixture[key] = result;
	return result;
}

async function search(input: Parameters<ConversationService["threads"]>[0]) {
	const context = await access.requestContext(actor, "google.threads", false);
	const operation = () =>
		service.threads({ mailboxAccountId: mainAccount, ...input }, actor);
	return context ? withAccess(context, operation) : operation();
}
const ids = (result: Awaited<ReturnType<typeof search>>) =>
	result.threads.map((thread) => thread.id).sort();
const expected = (...keys: string[]) =>
	keys.map((key) => fixtureMail(key).threadId).sort();
const base = {
	folder: "all",
	q: needle,
	after: "2026-10-08",
	before: "2026-10-08",
	from,
	to,
};

async function grantForeign(canRead: boolean, canSend = false) {
	return changeMailboxPermissions(
		db,
		{
			actorId: foreign,
			ownerId: foreign,
			recipientId: actor,
			accountId: foreignAccount,
			action: canRead ? "mailbox.grant" : "mailbox.revoke",
		},
		async (tx) => {
			const before = await tx.mailboxAccountGrant.findUnique({
				where: {
					mailboxAccountId_recipientId: {
						mailboxAccountId: foreignAccount,
						recipientId: actor,
					},
				},
			});
			const after = { canRead, canSend, canDownload: false };
			const result = await tx.mailboxAccountGrant.upsert({
				where: {
					mailboxAccountId_recipientId: {
						mailboxAccountId: foreignAccount,
						recipientId: actor,
					},
				},
				create: {
					mailboxAccountId: foreignAccount,
					recipientId: actor,
					...after,
				},
				update: { ...after, version: { increment: 1 } },
			});
			return { result, before, after };
		},
	);
}

async function folders(accountId?: string) {
	const context = await access.requestContext(
		actor,
		"google.folderCounts",
		false,
	);
	const operation = () => service.folderCounts(actor, "mine", accountId);
	return context ? withAccess(context, operation) : operation();
}

beforeAll(async () => {
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	capturedPolicy = true;
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		createdWorkspace = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Advanced search fixture",
				slug: "advanced-search-fixture",
				createdAt: new Date(),
			},
		});
	}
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
	}
	await db.mailboxAccount.createMany({
		data: [
			{
				id: mainAccount,
				userId: actor,
				provider: "IMAP",
				email: `${actor}@example.test`,
			},
			{
				id: secondAccount,
				userId: actor,
				provider: "IMAP",
				email: `second-${actor}@example.test`,
			},
			{
				id: foreignAccount,
				userId: foreign,
				provider: "IMAP",
				email: `${foreign}@example.test`,
			},
			{
				id: legacyAccount,
				userId: actor,
				provider: "ZOHO",
				email: `legacy-${actor}@example.test`,
				legacyDefault: true,
			},
		],
	});
	await db.mailLabel.createMany({
		data: [
			{ id: labelA, userId: actor, name: "A" },
			{ id: labelB, userId: actor, name: "B" },
			{ id: foreignLabel, userId: foreign, name: "Foreign" },
		],
	});
	await db.mailboxAccountFolder.createMany({
		data: [
			{
				id: alphaFolder,
				mailboxAccountId: mainAccount,
				path: "Alpha",
				kind: "OTHER",
			},
			{
				id: betaFolder,
				mailboxAccountId: secondAccount,
				path: "Beta",
				kind: "OTHER",
			},
			{
				id: secondInbox,
				mailboxAccountId: secondAccount,
				path: "INBOX",
				kind: "INBOX",
			},
			{
				id: secondSent,
				mailboxAccountId: secondAccount,
				path: "SENT",
				kind: "SENT",
			},
			{
				id: secretFolder,
				mailboxAccountId: foreignAccount,
				path: secretPath,
				kind: "OTHER",
			},
		],
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	await mail("both", { labels: [labelA, labelB], filename: "quotation.pdf" });
	await db.mailboxAccountGrant.create({
		data: {
			mailboxAccountId: foreignAccount,
			recipientId: actor,
			canRead: false,
			canSend: true,
		},
	});
	await db.emailMessageSync.create({
		data: {
			messageId: fixtureMail("both").messageId,
			userId: foreign,
			source: `imap:${foreignAccount}`,
			mailboxAccountId: foreignAccount,
			folderId: secretFolder,
			inbox: false,
		},
	});
	await mail("from-only", { to: "other@example.test", labels: [labelA] });
	await mail("to-only", {
		from: "other@example.test",
		kind: "cc",
		labels: [labelB],
	});
	await mail("neither", {
		from: "other@example.test",
		to: "other@example.test",
		labels: [labelA],
	});
	await mail("outside-date", {
		at: new Date("2026-10-05T04:00:00Z"),
		labels: [labelA],
	});
	await mail("wrong-keyword", { q: "Unrelated quotation", labels: [labelA] });
	const split = await mail("split", {
		to: "other@example.test",
		labels: [labelA],
	});
	await mail("split-second", {
		threadId: split.threadId,
		from: "other@example.test",
		labels: [labelB],
	});
	const mixed = await mail("mixed", {
		from: "other@example.test",
		to: "other@example.test",
		q: "Visible ordinary message",
	});
	await mail("mixed-private", {
		threadId: mixed.threadId,
		owner: foreign,
		q: `${needle} PrivateAdvancedOnly`,
		labels: [labelA, labelB],
	});
	await mail("shared", {
		owner: foreign,
		q: "SharedRevocationNeedle",
		labels: [labelA, labelB],
	});
	await mail("foreign-label-relation", {
		q: "ForeignLabelAssociation",
		labels: [foreignLabel],
	});
	await db.mailLabelMessage.create({
		data: {
			userId: foreign,
			labelId: foreignLabel,
			messageId: fixtureMail("both").messageId,
		},
	});
	const trash = await mail("trash", {
		q: "PersonalStateNeedle",
		labels: [labelA, labelB],
	});
	await db.mailPersonalState.create({
		data: {
			userId: actor,
			messageId: trash.messageId,
			isRead: false,
			starred: false,
			deletedAt: stamp,
		},
	});
	const archive = await mail("archive", {
		q: "PersonalStateNeedle",
		labels: [labelA, labelB],
	});
	await db.mailPersonalState.create({
		data: {
			userId: actor,
			messageId: archive.messageId,
			isRead: false,
			starred: false,
			archivedAt: stamp,
		},
	});
	for (const [key, folderId, direction, inbox] of [
		["custom-copy", betaFolder, "INBOUND", false],
		["inbox-copy", secondInbox, "INBOUND", true],
		["sent-copy", secondSent, "OUTBOUND", false],
	] as const) {
		const copy = await mail(key, {
			q: "FolderBoundaryNeedle",
			folderId: alphaFolder,
			direction,
			inbox: false,
		});
		await db.emailMessageSync.create({
			data: {
				messageId: copy.messageId,
				userId: actor,
				source: `imap:${secondAccount}`,
				mailboxAccountId: secondAccount,
				folderId,
				inbox,
			},
		});
	}
});

afterAll(async () => {
	await db.activity.deleteMany({ where: { createdById: { in: users } } });
	await db.emailThread.deleteMany({
		where: { rootMessageId: { startsWith: run } },
	});
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMailboxGrant.deleteMany({
		where: { OR: [{ ownerId: { in: users } }, { recipientId: { in: users } }] },
	});
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (capturedPolicy) {
		if (beforePolicy)
			await db.accessPolicy.upsert({
				where: { id: WORKSPACE_ID },
				create: beforePolicy,
				update: beforePolicy,
			});
		else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	}
	if (
		createdWorkspace &&
		!(await db.member.count({ where: { organizationId: WORKSPACE_ID } }))
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	for (const remaining of [
		await db.user.count({ where: { id: { in: users } } }),
		await db.emailThread.count({
			where: { rootMessageId: { startsWith: run } },
		}),
		await db.emailMessage.count({
			where: { rfcMessageId: { startsWith: run } },
		}),
		await db.mailboxAccount.count({ where: { userId: { in: users } } }),
		await db.mailboxAccountFolder.count({
			where: { mailboxAccountId: { startsWith: run } },
		}),
		await db.mailLabel.count({ where: { userId: { in: users } } }),
		await db.mailLabelMessage.count({ where: { userId: { in: users } } }),
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
		await db.account.count({ where: { id: googleIdentity } }),
		await db.activity.count({ where: { createdById: { in: users } } }),
		await db.mailboxSync.count({ where: { userId: { in: users } } }),
		await db.zohoMailbox.count({ where: { userId: { in: users } } }),
	])
		expect(remaining).toBe(0);
	if (capturedPolicy)
		expect(
			await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		).toEqual(beforePolicy);
});

describe("advanced search combinations preserve readable message boundaries", () => {
	it("defaults old links to ALL, validates the label limit and additive enums", () => {
		expect(threadListInput.parse({})).toMatchObject({
			addressMatch: "ALL",
			labelIds: [],
			labelMatch: "ALL",
		});
		for (const input of [
			{ addressMatch: "OR" },
			{ labelMatch: "OR" },
			{ labelIds: [""] },
			{ labelIds: Array.from({ length: 21 }, (_, i) => `${i}`) },
		])
			expect(threadListInput.safeParse(input).success).toBe(false);
		expect(
			threadListInput.parse({
				addressMatch: "ANY",
				labelIds: [labelA],
				labelMatch: "ANY",
			}),
		).toMatchObject({
			addressMatch: "ANY",
			labelIds: [labelA],
			labelMatch: "ANY",
		});
	});
	it("applies ALL or ANY only within from/to on the same visible message", async () => {
		expect(ids(await search(base))).toEqual(expected("both"));
		expect(ids(await search({ ...base, addressMatch: "ALL" }))).toEqual(
			expected("both"),
		);
		expect(ids(await search({ ...base, addressMatch: "ANY" }))).toEqual(
			expected("both", "from-only", "to-only", "split"),
		);
		expect(
			ids(
				await search({
					...base,
					from: " SELLER@EXAMPLE.TEST ",
					to: " BUYER@EXAMPLE.TEST ",
					addressMatch: "ANY",
				}),
			),
		).toEqual(expected("both", "from-only", "to-only", "split"));
	});
	it("keeps keyword, date and attachments ANDed with the address group", async () => {
		expect(
			ids(
				await search({ ...base, addressMatch: "ANY", attachmentFilter: "has" }),
			),
		).toEqual(expected("both"));
		expect(
			ids(
				await search({
					...base,
					addressMatch: "ANY",
					attachmentFilter: "none",
				}),
			),
		).toEqual(expected("from-only", "to-only", "split"));
		expect(
			ids(
				await search({
					...base,
					addressMatch: "ANY",
					q: "PrivateAdvancedOnly",
				}),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					...base,
					addressMatch: "ANY",
					after: "2026-10-05",
					before: "2026-10-05",
				}),
			),
		).toEqual(expected("outside-date"));
	});
	it("combines personal labels independently and never borrows across thread messages", async () => {
		expect(
			ids(
				await search({
					...base,
					addressMatch: "ANY",
					labelIds: [labelA, labelB],
				}),
			),
		).toEqual(expected("both"));
		expect(
			ids(
				await search({
					...base,
					addressMatch: "ANY",
					labelIds: [labelA, labelB],
					labelMatch: "ANY",
				}),
			),
		).toEqual(expected("both", "from-only", "to-only", "split"));
		expect(
			ids(await search({ ...base, addressMatch: "ANY", labelIds: [labelA] })),
		).toEqual(expected("both", "from-only", "split"));
		expect(
			ids(await search({ ...base, labelIds: [labelA, labelA, labelB] })),
		).toEqual(expected("both"));
	});
	it("uses only labels and relations owned by the caller without disclosing foreign IDs", async () => {
		for (const labelMatch of ["ALL", "ANY"] as const)
			expect(
				ids(
					await search({ folder: "all", labelIds: [foreignLabel], labelMatch }),
				),
			).toEqual([]);
		expect(
			ids(
				await search({ ...base, labelIds: [labelA, `${run}-missing-label`] }),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					...base,
					labelIds: [labelA, `${run}-missing-label`],
					labelMatch: "ANY",
				}),
			),
		).toEqual(expected("both"));
		expect(
			ids(
				await search({
					folder: "all",
					q: "ForeignLabelAssociation",
					labelIds: [foreignLabel],
				}),
			),
		).toEqual([]);
	});
	it("preserves explicit account and personal archive/trash boundaries", async () => {
		expect(
			ids(
				await search({
					...base,
					addressMatch: "ANY",
					mailboxAccountId: secondAccount,
				}),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					folder: "all",
					q: "PersonalStateNeedle",
					labelIds: [labelA, labelB],
				}),
			),
		).toEqual(expected("archive"));
		expect(
			ids(
				await search({
					folder: "inbox",
					q: "PersonalStateNeedle",
					labelIds: [labelA, labelB],
				}),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					folder: "crm-archive",
					q: "PersonalStateNeedle",
					labelIds: [labelA, labelB],
				}),
			),
		).toEqual(expected("archive"));
		expect(
			ids(
				await search({
					folder: "crm-trash",
					q: "PersonalStateNeedle",
					labelIds: [labelA, labelB],
				}),
			),
		).toEqual(expected("trash"));
	});
	it("paginates the combined conditions without repeated or skipped thread IDs", async () => {
		const collected: string[] = [];
		let cursor: string | undefined;
		for (let page = 0; page < 5; page++) {
			const result = await search({
				...base,
				addressMatch: "ANY",
				labelIds: [labelA, labelB],
				labelMatch: "ANY",
				limit: 2,
				cursor,
			});
			collected.push(...result.threads.map((thread) => thread.id));
			if (!result.nextCursor) break;
			cursor = result.nextCursor;
		}
		expect(collected.length).toBe(4);
		expect(new Set(collected).size).toBe(4);
		expect(collected.sort()).toEqual(
			expected("both", "from-only", "to-only", "split"),
		);
	});
	it("removes shared search hits after real account revocation even with an old scope", async () => {
		const shared = {
			...base,
			q: "SharedRevocationNeedle",
			scope: "shared" as const,
			mailboxAccountId: foreignAccount,
			labelIds: [labelA, labelB],
		};
		await grantForeign(true);
		expect(ids(await search(shared))).toEqual(expected("shared"));
		const context = await access.requestContext(actor, "google.threads", false);
		if (!context) throw new Error("Required pre-revoke scope missing.");
		await grantForeign(false);
		await expect(search(shared)).rejects.toBeInstanceOf(NotFoundException);
		expect(
			ids(await search({ ...shared, mailboxAccountId: undefined })),
		).toEqual([]);
		expect(
			(
				await withAccess(context, () =>
					service.threads({ ...shared, mailboxAccountId: undefined }, actor),
				)
			).threads,
		).toEqual([]);
	});
});

describe("selected mailbox folders use the same account copy", () => {
	it("does not reveal a private source folder merely because its RFC message is already owned", async () => {
		await grantForeign(false, true);
		expect((await folders()).some((folder) => folder.path === secretPath)).toBe(
			false,
		);
		expect(
			ids(
				await search({
					folder: secretPath,
					mailboxAccountId: undefined,
					q: needle,
				}),
			),
		).toEqual([]);
		await grantForeign(true);
		expect(
			(await folders()).find((folder) => folder.path === secretPath)?.total,
		).toBe(1);
		expect(
			ids(
				await search({
					folder: secretPath,
					mailboxAccountId: undefined,
					q: needle,
				}),
			),
		).toEqual(expected("both"));
		const context = await access.requestContext(actor, "google.threads", false);
		if (!context) throw new Error("Required pre-revoke scope missing.");
		await grantForeign(false);
		expect((await folders()).some((folder) => folder.path === secretPath)).toBe(
			false,
		);
		expect(
			ids(
				await search({
					folder: secretPath,
					mailboxAccountId: undefined,
					q: needle,
				}),
			),
		).toEqual([]);
		expect(
			(
				await withAccess(context, () =>
					service.threads({ folder: secretPath, q: needle }, actor),
				)
			).threads,
		).toEqual([]);
	});
	it("keeps a false account grant authoritative over both compatibility and granular legacy access", async () => {
		await db.mailboxAccount.update({
			where: { id: foreignAccount },
			data: { legacyDefault: true },
		});
		await db.mailboxShare.create({
			data: { ownerId: foreign, recipientId: actor },
		});
		await db.accessMailboxGrant.create({
			data: { ownerId: foreign, recipientId: actor, canRead: true },
		});
		for (const enabled of [false, true]) {
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled },
			});
			expect(
				(await folders()).some((folder) => folder.path === secretPath),
			).toBe(false);
			expect(
				ids(
					await search({
						folder: secretPath,
						mailboxAccountId: undefined,
						q: needle,
					}),
				),
			).toEqual([]);
		}
		await db.mailboxAccount.update({
			where: { id: foreignAccount },
			data: { legacyDefault: false },
		});
		await db.mailboxShare.delete({
			where: { ownerId_recipientId: { ownerId: foreign, recipientId: actor } },
		});
		await db.accessMailboxGrant.delete({
			where: { ownerId_recipientId: { ownerId: foreign, recipientId: actor } },
		});
	});
	it("cannot borrow custom, inbox or sent membership from another copy", async () => {
		const input = { folder: "all", q: "FolderBoundaryNeedle" };
		expect(ids(await search({ ...input, folder: "Alpha" }))).toEqual(
			expected("custom-copy", "inbox-copy", "sent-copy"),
		);
		expect(ids(await search({ ...input, folder: "Beta" }))).toEqual([]);
		expect(ids(await search({ ...input, folder: "inbox" }))).toEqual([]);
		expect(ids(await search({ ...input, folder: "sent" }))).toEqual([]);
		expect(
			ids(
				await search({
					...input,
					folder: "Beta",
					mailboxAccountId: secondAccount,
				}),
			),
		).toEqual(expected("custom-copy"));
		expect(
			ids(
				await search({
					...input,
					folder: "inbox",
					mailboxAccountId: secondAccount,
				}),
			),
		).toEqual(expected("inbox-copy"));
		expect(
			ids(
				await search({
					...input,
					folder: "sent",
					mailboxAccountId: secondAccount,
				}),
			),
		).toEqual(expected("sent-copy"));
		expect(
			ids(
				await search({ ...input, folder: "Beta", mailboxAccountId: undefined }),
			),
		).toEqual(expected("custom-copy"));
		expect(
			ids(
				await search({
					...input,
					folder: "inbox",
					mailboxAccountId: undefined,
				}),
			),
		).toEqual(expected("custom-copy", "inbox-copy"));
	});
	it("reports account-specific folder counts consistent with the filtered messages", async () => {
		const context = await access.requestContext(
			actor,
			"google.folderCounts",
			false,
		);
		if (!context) throw new Error("Required folder access scope missing.");
		const counts = await withAccess(context, () =>
			service.folderCounts(actor, "mine", secondAccount),
		);
		expect(counts.find((folder) => folder.kind === "INBOX")?.total).toBe(1);
		expect(counts.find((folder) => folder.kind === "SENT")?.total).toBe(1);
		expect(counts.find((folder) => folder.path === "Beta")?.total).toBe(1);
		expect(counts.some((folder) => folder.path === "Alpha")).toBe(false);
	});
	it("retains verified legacy Zoho folders and legacy SMTP sent copies", async () => {
		const mailbox = await db.zohoMailbox.create({
			data: {
				userId: actor,
				email: `legacy-${actor}@example.test`,
				encryptedPassword: "synthetic-not-a-real-password",
			},
		});
		await db.mailboxAccount.update({
			where: { id: legacyAccount },
			data: { legacyZohoMailboxId: mailbox.id },
		});
		const folder = await db.zohoMailboxFolder.create({
			data: { mailboxId: mailbox.id, kind: "SENT", path: "LegacySent" },
		});
		const copy = await mail("legacy-folder", {
			accountId: null,
			source: "zoho",
			inbox: false,
			q: "LegacyFolderNeedle",
		});
		await db.emailMessageFolder.create({
			data: {
				messageId: copy.messageId,
				folderId: folder.id,
				providerMessageId: "legacy-provider-sent",
			},
		});
		expect(
			ids(
				await search({
					folder: "sent",
					mailboxAccountId: legacyAccount,
					q: "LegacyFolderNeedle",
				}),
			),
		).toEqual(expected("legacy-folder"));
		expect(
			ids(
				await search({
					folder: "sent",
					mailboxAccountId: mainAccount,
					q: "LegacyFolderNeedle",
				}),
			),
		).toEqual([]);
		await mail("legacy-smtp", {
			accountId: null,
			source: "crm-smtp",
			inbox: false,
			direction: "OUTBOUND",
			from: `legacy-${actor}@example.test`,
			q: "LegacySmtpNeedle",
		});
		expect(
			ids(
				await search({
					folder: "sent",
					mailboxAccountId: legacyAccount,
					q: "LegacySmtpNeedle",
				}),
			),
		).toEqual(expected("legacy-smtp"));
		await mail("account-smtp", {
			inbox: false,
			direction: "OUTBOUND",
			source: `crm-smtp:${mainAccount}`,
			q: "AccountSmtpNeedle",
		});
		expect(
			ids(await search({ folder: "sent", q: "AccountSmtpNeedle" })),
		).toEqual(expected("account-smtp"));
	});
	it("cannot use a legacy owner fallback after that Zoho mailbox is linked to another account", async () => {
		const mailbox = await db.zohoMailbox.findUnique({
			where: { userId: actor },
		});
		if (!mailbox) throw new Error("Required legacy Zoho fixture missing.");
		await db.mailboxAccount.update({
			where: { id: legacyAccount },
			data: { legacyZohoMailboxId: null },
		});
		await db.mailboxAccount.update({
			where: { id: secondAccount },
			data: { legacyZohoMailboxId: mailbox.id },
		});
		try {
			expect(
				ids(
					await search({
						folder: "sent",
						mailboxAccountId: legacyAccount,
						q: "LegacyFolderNeedle",
					}),
				),
			).toEqual([]);
			expect(
				(await folders(legacyAccount)).some(
					(folder) => folder.path === "LegacySent",
				),
			).toBe(false);
		} finally {
			await db.mailboxAccount.update({
				where: { id: secondAccount },
				data: { legacyZohoMailboxId: null },
			});
			await db.mailboxAccount.update({
				where: { id: legacyAccount },
				data: { legacyZohoMailboxId: mailbox.id },
			});
		}
	});
	it("persists real Gmail SENT labels independently from INBOX without inferring direction", async () => {
		const email = `gmail-${actor}@example.test`;
		await db.account.create({
			data: {
				id: googleIdentity,
				userId: actor,
				accountId: `${run}-subject`,
				providerId: "google-mail",
			},
		});
		await db.mailboxAccount.create({
			data: {
				id: gmailAccount,
				userId: actor,
				provider: "GMAIL",
				email,
				oauthAccountId: googleIdentity,
			},
		});
		const row = await db.mailboxSync.create({
			data: {
				userId: actor,
				mailboxAccountId: gmailAccount,
				source: `gmail:${gmailAccount}`,
				cursor: JSON.stringify({ historyId: "10", mailbox: email }),
			},
		});
		const ingestion = new MailIngestionService(
			db,
			new ActivityStampService(db),
			{ mailReceived: async () => {}, inquiryChanged: async () => {} } as never,
		);
		const sync = new GmailSyncService(
			db,
			{
				profile: async () => ({
					outcome: "ok",
					data: { emailAddress: email, historyId: "20" },
				}),
				listHistory: async () => ({
					outcome: "ok",
					data: {
						historyId: "20",
						history: [
							{
								messagesAdded: [
									{ message: { id: "sent-inbox" } },
									{ message: { id: "outbound-without-sent" } },
								],
							},
						],
					},
				}),
				getMessage: async (_token: string, id: string) => ({
					outcome: "ok",
					data: {
						id,
						labelIds: id === "sent-inbox" ? ["SENT", "INBOX"] : ["SENT_EXTRA"],
						internalDate: `${stamp.getTime()}`,
						payload: {
							headers: [
								{ name: "From", value: email },
								{ name: "To", value: email },
								{
									name: "Message-ID",
									value: `<${run}-gmail-${id}@example.test>`,
								},
								{ name: "Subject", value: "GmailFolderNeedle" },
							],
							mimeType: "text/plain",
							body: {
								data: Buffer.from("Synthetic Gmail fixture").toString(
									"base64url",
								),
							},
						},
					},
				}),
			} as never,
			{
				accessTokenFor: async () => ({
					outcome: "ok",
					accessToken: "synthetic",
				}),
			} as never,
			new SyncStateService(db),
			ingestion,
		);
		expect(await sync.sync(row)).toMatchObject({
			status: "synced",
			messagesWritten: 2,
		});
		const copies = await db.emailMessageSync.findMany({
			where: { mailboxAccountId: gmailAccount },
			include: {
				folder: true,
				message: { select: { threadId: true, direction: true } },
			},
		});
		const sent = copies.find((copy) => copy.providerMessageId === "sent-inbox");
		const other = copies.find(
			(copy) => copy.providerMessageId === "outbound-without-sent",
		);
		if (!sent) throw new Error("Required persisted Gmail copy missing.");
		expect(sent).toMatchObject({
			inbox: true,
			folder: { mailboxAccountId: gmailAccount, kind: "SENT", path: "SENT" },
		});
		expect(other).toMatchObject({
			inbox: false,
			folderId: null,
			message: { direction: "OUTBOUND" },
		});
		expect(
			ids(
				await search({
					folder: "sent",
					mailboxAccountId: gmailAccount,
					q: "GmailFolderNeedle",
				}),
			),
		).toEqual([sent.message.threadId]);
		expect(
			ids(
				await search({
					folder: "inbox",
					mailboxAccountId: gmailAccount,
					q: "GmailFolderNeedle",
				}),
			),
		).toEqual([sent.message.threadId]);
		expect(
			(
				await search({
					folder: "all",
					mailboxAccountId: gmailAccount,
					q: "GmailFolderNeedle",
				})
			).threads,
		).toHaveLength(2);
		await db.emailMessageSync.create({
			data: {
				messageId: sent.messageId,
				userId: actor,
				mailboxAccountId: mainAccount,
				source: `imap:${mainAccount}`,
				folderId: alphaFolder,
				inbox: false,
			},
		});
		expect(
			ids(await search({ folder: "sent", q: "GmailFolderNeedle" })),
		).toEqual([]);
		expect(
			ids(await search({ folder: "inbox", q: "GmailFolderNeedle" })),
		).toEqual([]);
		expect(
			await db.mailboxAccountFolder.count({
				where: { mailboxAccountId: gmailAccount },
			}),
		).toBe(1);
	});
});

describe("reply relationships and multiple mailbox searches", () => {
	it("matches one address as sender OR To/CC while keeping other groups conjunctive", async () => {
		expect(
			ids(
				await search({
					folder: "all",
					q: needle,
					after: "2026-10-08",
					before: "2026-10-08",
					address: from,
					labelIds: [labelA],
					labelMatch: "ANY",
				}),
			),
		).toEqual(expected("both", "from-only", "split"));
		expect(
			ids(
				await search({
					folder: "all",
					q: needle,
					address: "nobody@example.test",
					labelIds: [labelA],
				}),
			),
		).toEqual([]);
	});
	it("matches address words split on @ and dots, not arbitrary fragments", async () => {
		const q = "AddressTermNeedle";
		await mail("term-inbound", {
			q,
			from: "alisourcepro@service.alibaba.com",
		});
		await mail("term-outbound", {
			q,
			direction: "OUTBOUND",
			from: "seller@example.test",
			to: "mercychinonyelum2025@gmail.com",
			kind: "cc",
		});
		await mail("term-hidden", {
			q,
			from: "seller@example.test",
			to: "quiet@alibaba.com",
		});
		await db.emailMessage.update({
			where: { id: fixtureMail("term-hidden").messageId },
			data: {
				recipients: [{ email: "quiet@alibaba.com", kind: "bcc" }],
			},
		});
		const terms = await db.emailMessage.findUniqueOrThrow({
			where: { id: fixtureMail("term-inbound").messageId },
			select: { fromSearch: true, recipientSearch: true },
		});
		expect(terms.fromSearch.split("\n")).toContain(
			" alisourcepro service alibaba com",
		);
		expect(terms.recipientSearch.split("\n")).toContain(" buyer example test");
		const byAddress = async (address: string) =>
			ids(await search({ folder: "all", q, address }));
		for (const address of [
			"alibaba.com",
			"alibaba",
			"alisourcepro",
			" ALISOURCEPRO@SERVICE.ALIBABA.COM ",
			"@alibaba.com",
		])
			expect(await byAddress(address)).toEqual(expected("term-inbound"));
		expect(await byAddress("sourcepro")).toEqual([]);
		expect(await byAddress("libaba.com")).toEqual([]);
		expect(await byAddress("gmail")).toEqual(expected("term-outbound"));
		expect(await byAddress("mercychinonyelum2025")).toEqual(
			expected("term-outbound"),
		);
		expect(await byAddress("nyelum2025")).toEqual([]);
		expect(await byAddress("quiet")).toEqual([]);
		expect(await byAddress("alisou")).toEqual(expected("term-inbound"));
		expect(await byAddress("service alib")).toEqual(expected("term-inbound"));
		expect(await byAddress("alibaba service")).toEqual([]);
		expect(await byAddress("serv alibaba")).toEqual([]);
		expect(await byAddress("mercy")).toEqual(expected("term-outbound"));
		expect(await byAddress("2025")).toEqual(expected("term-outbound"));
		expect(
			ids(await search({ folder: "all", q, from: "service.alibaba.com" })),
		).toEqual(expected("term-inbound"));
		expect(ids(await search({ folder: "all", q, to: "gmail.com" }))).toEqual(
			expected("term-outbound"),
		);
		expect(ids(await search({ folder: "all", q, from: "gmail.com" }))).toEqual(
			[],
		);
	});
	it("uses all selected authorized mailbox copies with stable deduplicated pagination", async () => {
		const key = "multi-account-first";
		const first = await mail(key, { q: "MultiAccountNeedle" });
		await db.emailMessageSync.create({
			data: {
				messageId: first.messageId,
				userId: actor,
				mailboxAccountId: secondAccount,
				source: `imap:${secondAccount}`,
				direction: "INBOUND",
				inbox: true,
			},
		});
		await mail("multi-account-second", {
			q: "MultiAccountNeedle",
			accountId: secondAccount,
		});
		const collected: string[] = [];
		let cursor: string | undefined;
		for (let page = 0; page < 4; page++) {
			const result = await search({
				folder: "all",
				q: "MultiAccountNeedle",
				mailboxAccountIds: [mainAccount, secondAccount],
				limit: 1,
				cursor,
			});
			collected.push(...result.threads.map((thread) => thread.id));
			if (!result.nextCursor) break;
			cursor = result.nextCursor;
		}
		expect(collected.length).toBe(2);
		expect(new Set(collected).size).toBe(2);
		expect(collected.sort()).toEqual(expected(key, "multi-account-second"));
		await grantForeign(false);
		await expect(
			search({
				folder: "all",
				mailboxAccountIds: [mainAccount, foreignAccount],
			}),
		).rejects.toBeInstanceOf(NotFoundException);
	});
	it("counts visible manual outbound replies and excludes unrelated and automatic messages", async () => {
		const incoming = await mail("reply-original", { q: "ReplyStateNeedle" });
		const original = await db.emailMessage.findUniqueOrThrow({
			where: { id: incoming.messageId },
			select: { rfcMessageId: true },
		});
		const query = {
			folder: "all",
			q: "ReplyStateNeedle",
			mailDirection: "received" as const,
		};
		expect(ids(await search({ ...query, replyState: "unreplied" }))).toEqual([
			incoming.threadId,
		]);
		const automatic = await mail("reply-auto", {
			direction: "OUTBOUND",
			inReplyTo: original.rfcMessageId,
			autoResponse: true,
			threadId: incoming.threadId,
		});
		await persistMailReplyReference(db, automatic.messageId);
		expect(ids(await search({ ...query, replyState: "replied" }))).toEqual([]);
		const foreignReply = await mail("reply-foreign", {
			owner: foreign,
			direction: "OUTBOUND",
			inReplyTo: original.rfcMessageId,
		});
		await persistMailReplyReference(db, foreignReply.messageId);
		expect(ids(await search({ ...query, replyState: "replied" }))).toEqual([]);
		await mail("reply-unrelated", {
			direction: "OUTBOUND",
			threadId: incoming.threadId,
		});
		expect(ids(await search({ ...query, replyState: "replied" }))).toEqual([]);
		const manual = await mail("reply-manual", {
			direction: "OUTBOUND",
			inReplyTo: `<${original.rfcMessageId}>`,
			threadId: incoming.threadId,
		});
		await persistMailReplyReference(db, manual.messageId);
		expect(ids(await search({ ...query, replyState: "replied" }))).toEqual([
			incoming.threadId,
		]);
		expect(ids(await search({ ...query, replyState: "unreplied" }))).toEqual(
			[],
		);
		await db.mailPersonalState.create({
			data: {
				userId: actor,
				messageId: manual.messageId,
				deletedAt: stamp,
				isRead: true,
				starred: false,
			},
		});
		expect(ids(await search({ ...query, replyState: "replied" }))).toEqual([
			incoming.threadId,
		]);
		expect(
			ids(
				await search({
					...query,
					replyState: "replied",
					mailboxAccountIds: [secondAccount],
				}),
			),
		).toEqual([]);
	});
	it("links replies whose original message arrives later without inferring from thread membership", async () => {
		const reference = `${run}-reply-late-original@example.test`;
		const reply = await mail("reply-before-original", {
			direction: "OUTBOUND",
			inReplyTo: reference,
		});
		await persistMailReplyReference(db, reply.messageId);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: reply.messageId },
				})
			).replyParentId,
		).toBeNull();
		const original = await mail("reply-late-original", {
			q: "LateReplyNeedle",
		});
		await persistMailReplyReference(db, original.messageId);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: reply.messageId },
				})
			).replyParentId,
		).toBe(original.messageId);
		expect(
			ids(
				await search({
					folder: "all",
					q: "LateReplyNeedle",
					replyState: "replied",
				}),
			),
		).toEqual([original.threadId]);
	});
});

describe("system tags and customer text searches", () => {
	it("enforces mutation permission, supports tag filters and rejects tags outside the source taxonomy", async () => {
		const tagged = await mail("tagged", { q: "SystemTagNeedle" });
		await expect(
			service.setSystemTags(actor, tagged.messageId, ["11"]),
		).rejects.toThrow();
		await db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: [
					{ resource: "mail", action: "read", scope: "own" },
					{ resource: "mail", action: "update", scope: "own" },
				],
			},
		});
		const context = await access.requestContext(
			actor,
			"google.setSystemTags",
			true,
		);
		if (!context) throw Error("Scoped mutation required");
		await withAccess(context, () =>
			service.setSystemTags(actor, tagged.messageId, ["11", "13", "13"]),
		);
		expect(
			ids(
				await search({
					folder: "all",
					q: "SystemTagNeedle",
					systemTagIds: ["11"],
				}),
			),
		).toEqual([tagged.threadId]);
		expect(
			ids(
				await search({
					folder: "all",
					q: "SystemTagNeedle",
					systemTagIds: ["12"],
				}),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					folder: "all",
					q: "SystemTagNeedle",
					systemTagIds: ["11", "13"],
					systemTagMatch: "ALL",
				}),
			),
		).toEqual([tagged.threadId]);
		expect(
			ids(
				await search({
					folder: "all",
					q: "SystemTagNeedle",
					systemTagIds: ["11", "12"],
					systemTagMatch: "ALL",
				}),
			),
		).toEqual([]);
		await expect(
			withAccess(context, () =>
				service.setSystemTags(actor, tagged.messageId, ["invalid"]),
			),
		).rejects.toThrow("Invalid system mail tags.");
		await expect(
			withAccess(context, () =>
				service.setSystemTags(actor, fixtureMail("mixed-private").messageId, [
					"11",
				]),
			),
		).rejects.toThrow();
		await withAccess(context, () =>
			service.setSystemTags(actor, tagged.messageId, []),
		);
		expect(
			ids(
				await search({
					folder: "all",
					q: "SystemTagNeedle",
					systemTagIds: ["11"],
				}),
			),
		).toEqual([]);
	});
	it("links bracketed import namespace IDs using the recorded reply reference", async () => {
		const original = await mail("import-reference-original", {
			q: "ImportReferenceNeedle",
		});
		const reference = `<import.test.original.${run}@crm.local>`;
		await db.emailMessage.update({
			where: { id: original.messageId },
			data: { rfcMessageId: reference },
		});
		const reply = await mail("import-reference-reply", {
			direction: "OUTBOUND",
			inReplyTo: reference,
		});
		await persistMailReplyReference(db, reply.messageId);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: reply.messageId },
				})
			).replyParentId,
		).toBe(original.messageId);
		expect(
			ids(
				await search({
					folder: "all",
					q: "ImportReferenceNeedle",
					replyState: "replied",
				}),
			),
		).toEqual([original.threadId]);
	});
});

describe("customer keyword search", () => {
	it("combines customer fields with mail filters and never searches hidden customer metadata", async () => {
		await db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: [
					{ resource: "mail", action: "read", scope: "own" },
					{ resource: "mail", action: "update", scope: "own" },
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "contact", action: "read", scope: "own" },
				],
			},
		});
		const company = await db.company.create({
			data: {
				name: `${run} CustomerKeywordName`,
				shortName: "CustomerKeywordShort",
				customerNumber: "CustomerKeywordNumber",
				domain: "customerkeyworddomain.test",
				website: "https://customerkeywordwebsite.test",
				email: "customerkeywordemail@example.test",
				phone: "CustomerKeywordPhone",
				ownerId: actor,
			},
		});
		const hidden = await db.company.create({
			data: { name: `${run} SecretCustomerKeyword`, ownerId: foreign },
		});
		const mailRow = await mail("customer-keyword", {
			q: "CustomerKeywordMail",
		});
		const hiddenMail = await mail("customer-keyword-hidden", {
			q: "CustomerKeywordMail",
		});
		await db.emailThread.update({
			where: { id: mailRow.threadId },
			data: { companyId: company.id },
		});
		await db.emailThread.update({
			where: { id: hiddenMail.threadId },
			data: { companyId: hidden.id },
		});
		for (const companySearch of [
			"CustomerKeywordName",
			"CustomerKeywordShort",
			"CustomerKeywordNumber",
			"customerkeyworddomain",
			"customerkeywordwebsite",
			"customerkeywordemail",
			"CustomerKeywordPhone",
		]) {
			expect(
				ids(
					await search({
						folder: "all",
						q: "CustomerKeywordMail",
						companySearch,
						link: "linked",
					}),
				),
			).toEqual([mailRow.threadId]);
		}
		expect(
			ids(
				await search({
					folder: "all",
					q: "CustomerKeywordMail",
					companySearch: "SecretCustomerKeyword",
				}),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					folder: "all",
					q: "wrong mail keyword",
					companySearch: "CustomerKeywordName",
				}),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					folder: "all",
					q: "CustomerKeywordMail",
					companySearch: "CustomerKeywordName",
					link: "unlinked",
				}),
			),
		).toEqual([]);
		await db.emailThread.updateMany({
			where: { id: { in: [mailRow.threadId, hiddenMail.threadId] } },
			data: { companyId: null },
		});
		await db.company.deleteMany({
			where: { id: { in: [company.id, hidden.id] } },
		});
	});
});
describe("concurrent reply synchronization", () => {
	it("links an original and its reply when both arrive in separate uncommitted transactions", async () => {
		for (let index = 0; index < 3; index++) {
			let arrivals = 0;
			let release: () => void = () => {};
			const ready = new Promise<void>((resolve) => {
				release = resolve;
			});
			const reference = `${run}-concurrent-original-${index}@example.test`;
			const create = (isReply: boolean) =>
				db.$transaction(async (tx) => {
					const rfcMessageId = isReply
						? `${run}-concurrent-reply-${index}@example.test`
						: reference;
					const thread = await tx.emailThread.create({
						data: {
							rootMessageId: rfcMessageId,
							firstMessageAt: stamp,
							lastMessageAt: stamp,
						},
					});
					const row = await tx.emailMessage.create({
						data: {
							threadId: thread.id,
							rfcMessageId,
							syncedByUserId: actor,
							fromEmail: from,
							recipients: [{ kind: "to", email: to }],
							body: "Concurrent fixture",
							sentAt: stamp,
							direction: isReply ? "OUTBOUND" : "INBOUND",
							inReplyToRfcMessageId: null,
							syncs: {
								create: {
									userId: actor,
									source: `imap:${mainAccount}`,
									mailboxAccountId: mainAccount,
									direction: isReply ? "OUTBOUND" : "INBOUND",
								},
							},
						},
					});
					arrivals++;
					if (arrivals === 2) release();
					await ready;
					await persistMailReplyReference(
						tx,
						row.id,
						isReply ? reference : undefined,
					);
					return row;
				});
			const [reply, original] = await Promise.all([
				create(true),
				create(false),
			]);
			expect(
				(await db.emailMessage.findUniqueOrThrow({ where: { id: reply.id } }))
					.replyParentId,
			).toBe(original.id);
		}
	});
});

describe("shared mailbox replies", () => {
	it("counts a reply sent through a shared mailbox even when the actor also owns its sent copy", async () => {
		const incoming = await mail("shared-reply-original", {
			owner: foreign,
			q: "SharedReplyNeedle",
		});
		const original = await db.emailMessage.findUniqueOrThrow({
			where: { id: incoming.messageId },
		});
		const reply = await mail("shared-reply-manual", {
			direction: "OUTBOUND",
			inReplyTo: original.rfcMessageId,
		});
		await db.emailMessageSync.create({
			data: {
				messageId: reply.messageId,
				userId: foreign,
				mailboxAccountId: foreignAccount,
				source: `crm-smtp:${foreignAccount}`,
				direction: "OUTBOUND",
			},
		});
		await persistMailReplyReference(db, reply.messageId);
		await grantForeign(true);
		expect(
			ids(
				await search({
					folder: "all",
					q: "SharedReplyNeedle",
					scope: "shared",
					mailboxAccountId: foreignAccount,
					replyState: "replied",
				}),
			),
		).toEqual([incoming.threadId]);
		await grantForeign(false);
		await expect(
			search({
				folder: "all",
				scope: "shared",
				mailboxAccountId: foreignAccount,
				replyState: "replied",
			}),
		).rejects.toBeInstanceOf(NotFoundException);
	});
	it("does not borrow a readable colleague reply when searching the actor's own mailbox", async () => {
		const incoming = await mail("own-reply-original", { q: "OwnReplyNeedle" });
		const original = await db.emailMessage.findUniqueOrThrow({
			where: { id: incoming.messageId },
		});
		const reply = await mail("own-reply-foreign-only", {
			owner: foreign,
			direction: "OUTBOUND",
			inReplyTo: original.rfcMessageId,
		});
		await persistMailReplyReference(db, reply.messageId);
		await grantForeign(true);
		expect(
			ids(
				await search({
					folder: "all",
					q: "OwnReplyNeedle",
					replyState: "replied",
				}),
			),
		).toEqual([]);
		expect(
			ids(
				await search({
					folder: "all",
					q: "OwnReplyNeedle",
					replyState: "unreplied",
				}),
			),
		).toEqual([incoming.threadId]);
		await grantForeign(false);
	});
});
