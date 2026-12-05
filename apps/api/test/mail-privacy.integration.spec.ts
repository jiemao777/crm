import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { db, type Prisma } from "@crm/db";
import { readMailHistory } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ActivitiesService } from "../src/activities/activities.service";
import { companyContactDates } from "../src/companies/company-contact-dates";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import {
	contentVersion,
	DRAFT_SELECT,
	EmailDraftService,
} from "../src/google/email-draft.service";
import {
	MailComposeService,
	startComposeInput,
} from "../src/google/mail-compose.service";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { MailAccountsService } from "../src/mail-accounts/mail-accounts.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const run = `mail-privacy-${Date.now()}`;
const [alice, bob, carol] = ["alice", "bob", "carol"].map(
	(name) => `${run}-${name}`,
) as [string, string, string];
const companyId = `${run}-company`;
const threadId = `${run}-mixed`;
const aliceMessage = `${run}-a`;
const bobMessage = `${run}-b`;
const attachmentId = `${run}-attachment`;
const stamp = new ActivityStampService(db);
const conversations = new ConversationService(db, {} as never, stamp);
const activities = new ActivitiesService(db, stamp);
const sharing = new MailSharingService(db);
const drafts = new EmailDraftService(db, {} as never, conversations);
requireOwnedMailDatabase();
const users = [alice, bob, carol];
let beforePolicy:
	| Prisma.AccessPolicyGetPayload<Record<string, never>>
	| null
	| undefined;
let workspaceCreated = false;

beforeAll(async () => {
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Mail privacy fixture",
				slug: "mail-privacy-fixture",
				createdAt: new Date(),
			},
		});
		workspaceCreated = true;
	}
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: false },
		update: { enabled: false },
	});
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === alice ? "owner" : id === bob ? "admin" : "member",
				createdAt: new Date(),
			},
		});
	}
	await db.company.create({
		data: { id: companyId, name: run, ownerId: alice },
	});
	await db.emailThread.create({
		data: {
			id: threadId,
			rootMessageId: run,
			companyId,
			subject: "BOB PRIVATE SUBJECT",
			firstMessageAt: new Date("2026-01-01"),
			lastMessageAt: new Date("2026-02-01"),
			messageCount: 2,
		},
	});
	for (const [id, userId, month, subject] of [
		[aliceMessage, alice, "01", "Alice message"],
		[bobMessage, bob, "02", "BOB PRIVATE SUBJECT"],
	] as const) {
		await db.emailMessage.create({
			data: {
				id,
				threadId,
				rfcMessageId: `${id}@example.test`,
				syncedByUserId: userId,
				syncs: { create: { userId, source: "privacy-test" } },
				direction: "INBOUND",
				fromEmail: `${id}-sender@example.test`,
				fromName: subject,
				recipients: [
					{ email: `${userId}@example.test`, kind: "to" },
					{ email: "secret-bcc@example.test", kind: "bcc" },
				],
				subject,
				snippet: subject,
				body: subject,
				sentAt: new Date(`2026-${month}-01`),
			},
		});
	}
	await db.emailAttachment.create({
		data: {
			id: attachmentId,
			messageId: bobMessage,
			filename: "private.txt",
			mimeType: "text/plain",
			size: 6,
			content: new Uint8Array(Buffer.from("secret")),
		},
	});
	await db.activity.create({
		data: {
			companyId,
			emailThreadId: threadId,
			createdById: bob,
			type: "EMAIL",
			subject: "BOB PRIVATE SUBJECT",
			body: "BOB PRIVATE BODY",
			occurredAt: new Date("2026-02-01"),
		},
	});
});

afterAll(async () => {
	await db.$transaction(
		async (tx) => {
			await tx.agentTask.deleteMany({
				where: {
					OR: [
						{ userId: { in: users } },
						{ companyId },
						{ emailThreadId: threadId },
					],
				},
			});
			await tx.accessAudit.deleteMany({ where: { actorId: { in: users } } });
			await tx.accessMailboxGrant.deleteMany({
				where: {
					OR: [{ ownerId: { in: users } }, { recipientId: { in: users } }],
				},
			});
			await tx.accessRecordShare.deleteMany({
				where: { userId: { in: users } },
			});
			await tx.accessMember.deleteMany({ where: { userId: { in: users } } });
			await tx.company.deleteMany({ where: { id: companyId } });
			await tx.emailThread.deleteMany({ where: { id: threadId } });
			await tx.member.deleteMany({ where: { userId: { in: users } } });
			await tx.user.deleteMany({ where: { id: { in: users } } });
			if (beforePolicy !== undefined) {
				if (beforePolicy)
					await tx.accessPolicy.upsert({
						where: { id: WORKSPACE_ID },
						create: beforePolicy,
						update: beforePolicy,
					});
				else await tx.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
			}
			if (
				workspaceCreated &&
				(await tx.member.count({ where: { organizationId: WORKSPACE_ID } })) ===
					0
			)
				await tx.organization.deleteMany({ where: { id: WORKSPACE_ID } });
		},
		{ timeout: 15000 },
	);
	expect(
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	).toBe(0);
	expect(await db.agentTask.count({ where: { userId: { in: users } } })).toBe(
		0,
	);
	if (beforePolicy !== undefined)
		expect(
			await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		).toEqual(beforePolicy);
});

describe("private mailboxes", () => {
	it("rejects self-sharing and recipients outside the workspace", async () => {
		await expect(sharing.grant(alice, alice)).rejects.toThrow();
		await expect(sharing.grant(alice, `${run}-missing`)).rejects.toThrow();
	});

	it("does not reveal or accept references to another owner's message in an otherwise owned thread", async () => {
		await expect(
			drafts.save(
				{
					threadId,
					inReplyTo: `${bobMessage}@example.test`,
					to: [],
					cc: [],
					bcc: [],
					subject: "",
					body: "",
				},
				alice,
			),
		).rejects.toThrow();
		await conversations.bulkThreadState(
			{ threadIds: [threadId], action: "star" },
			alice,
		);
		expect(
			(
				await db.mailPersonalState.findUniqueOrThrow({
					where: {
						userId_messageId: { userId: alice, messageId: aliceMessage },
					},
				})
			).starred,
		).toBe(true);
		expect(
			(await db.emailMessage.findUniqueOrThrow({ where: { id: aliceMessage } }))
				.starred,
		).toBe(false);
		expect(
			(await db.emailMessage.findUniqueOrThrow({ where: { id: bobMessage } }))
				.starred,
		).toBe(false);
	});
	it("projects only owned messages, subject, dates and counts from a mixed thread", async () => {
		const thread = await conversations.thread(threadId, alice);
		expect(thread.messageCount).toBe(1);
		expect(thread.subject).toBe("Alice message");
		expect(thread.lastMessageAt).toBe("2026-01-01T00:00:00.000Z");
		expect(thread.messages.map((message) => message.id)).toEqual([
			aliceMessage,
		]);
		expect(JSON.stringify(thread)).not.toContain("BOB PRIVATE");
		expect(JSON.stringify(thread)).not.toContain("secret-bcc");
	});
	it("counts attachments and contact dates only from readable messages", async () => {
		const alicePage = await conversations.threads({ folder: "all" }, alice);
		const bobPage = await conversations.threads({ folder: "all" }, bob);
		expect(
			alicePage.threads.find((row) => row.id === threadId)?.attachmentCount,
		).toBe(0);
		expect(
			bobPage.threads.find((row) => row.id === threadId)?.attachmentCount,
		).toBe(1);
		const at = new Date("2026-10-08T00:00:00Z");
		expect(
			(await companyContactDates(db, [companyId], alice, at)).get(companyId),
		).toBe("2026-01-01T00:00:00.000Z");
		expect(
			(await companyContactDates(db, [companyId], bob, at)).get(companyId),
		).toBe("2026-02-01T00:00:00.000Z");
		expect(
			(await companyContactDates(db, [companyId], carol, at)).has(companyId),
		).toBe(false);
	});
	it("uses communication time and excludes tasks and future meetings from last contact", async () => {
		const ids = [`${run}-call`, `${run}-future`, `${run}-task`];
		try {
			await db.activity.createMany({
				data: [
					{
						id: ids[0],
						companyId,
						createdById: alice,
						type: "CALL",
						occurredAt: new Date("2026-03-01"),
						createdAt: new Date("2026-09-01"),
					},
					{
						id: ids[1],
						companyId,
						createdById: alice,
						type: "MEETING",
						occurredAt: new Date("2027-01-01"),
					},
					{
						id: ids[2],
						companyId,
						createdById: alice,
						type: "TASK",
						createdAt: new Date("2026-10-01"),
					},
				],
			});
			expect(
				(
					await companyContactDates(
						db,
						[companyId],
						alice,
						new Date("2026-10-08"),
					)
				).get(companyId),
			).toBe("2026-03-01T00:00:00.000Z");
		} finally {
			await db.activity.deleteMany({ where: { id: { in: ids } } });
		}
	});

	it("does not give workspace administrators other people's messages", async () => {
		const thread = await conversations.thread(threadId, bob);
		expect(thread.messages.map((message) => message.id)).toEqual([bobMessage]);
		await expect(conversations.thread(threadId, carol)).rejects.toThrow();
		await expect(conversations.thread(threadId)).rejects.toThrow();
		await expect(
			conversations.attachmentContent(attachmentId, alice),
		).rejects.toThrow();
		expect(
			(await conversations.attachmentContent(attachmentId, bob)).filename,
		).toBe("private.txt");
	});

	it("filters search and timeline projections, not just the mailbox screen", async () => {
		const hiddenSearch = await conversations.threads(
			{ folder: "all", q: "BOB PRIVATE" },
			alice,
		);
		expect(hiddenSearch.threads).toHaveLength(0);
		const page = await conversations.threads(
			{ folder: "all", q: "Alice message", limit: 1 },
			alice,
		);
		expect(page.threads[0]?.messageCount).toBe(1);
		expect(page.threads[0]?.subject).toBe("Alice message");
		const timeline = await activities.timeline(
			{ companyId, limit: 20, filter: "all" },
			alice,
		);
		expect(timeline.entries[0]?.body).toBe("Alice message");
		expect(JSON.stringify(timeline)).not.toContain("BOB PRIVATE");
		expect((await activities.timelineCounts({ companyId }, carol)).email).toBe(
			0,
		);
		const suggestions = await conversations.recipientSuggestions(
			{ q: `${bobMessage}-sender` },
			alice,
		);
		expect(suggestions).toHaveLength(0);
	});

	it("paginates tied visible threads without duplicates or exposing private and filtered messages", async () => {
		const prefix = `${run}-pagination`;
		const tiedAt = new Date("2026-04-01T08:00:00Z");
		const visible = ["z", "m", "a"].map((suffix) => `${prefix}-${suffix}`);
		const excluded = `${prefix}-read-unlinked`;
		const privateThread = `${prefix}-private`;
		const fixtures = [
			...visible.map((id) => ({
				id,
				userId: alice,
				at: tiedAt,
				linked: true,
				read: false,
			})),
			{
				id: excluded,
				userId: alice,
				at: new Date("2026-05-01T08:00:00Z"),
				linked: false,
				read: true,
			},
			{
				id: privateThread,
				userId: bob,
				at: new Date("2026-06-01T08:00:00Z"),
				linked: true,
				read: false,
			},
		];
		try {
			for (const fixture of fixtures) {
				await db.emailThread.create({
					data: {
						id: fixture.id,
						rootMessageId: fixture.id,
						subject: fixture.id,
						companyId: fixture.linked ? companyId : null,
						firstMessageAt: fixture.at,
						lastMessageAt: fixture.at,
						messageCount: 1,
						messages: {
							create: {
								id: `${fixture.id}-message`,
								rfcMessageId: `${fixture.id}@example.test`,
								syncedByUserId: fixture.userId,
								syncs: {
									create: { userId: fixture.userId, source: "privacy-test" },
								},
								direction: "INBOUND",
								fromEmail: `${prefix}-sender@example.test`,
								recipients: [
									{ email: `${fixture.userId}@example.test`, kind: "to" },
								],
								subject: fixture.id,
								body: fixture.id,
								isRead: fixture.read,
								sentAt: fixture.at,
							},
						},
					},
				});
			}
			async function traverse(filters: {
				unreadOnly?: boolean;
				link?: "linked";
			}) {
				const seen: string[] = [];
				let cursor: string | undefined;
				let ended = false;
				for (let page = 0; page <= fixtures.length; page++) {
					const result = await conversations.threads(
						{ folder: "all", q: prefix, ...filters, cursor, limit: 1 },
						alice,
					);
					expect(result.threads.length).toBeLessThanOrEqual(1);
					expect(JSON.stringify(result)).not.toContain(privateThread);
					seen.push(...result.threads.map((thread) => thread.id));
					if (!result.nextCursor) {
						ended = true;
						break;
					}
					expect(result.threads).toHaveLength(1);
					expect(result.nextCursor).not.toBe(cursor);
					cursor = result.nextCursor;
				}
				expect(ended).toBe(true);
				expect(new Set(seen).size).toBe(seen.length);
				return seen;
			}
			expect(await traverse({})).toEqual([excluded, ...visible]);
			expect(await traverse({ unreadOnly: true, link: "linked" })).toEqual(
				visible,
			);
			expect(
				(
					await conversations.threads(
						{ folder: "all", q: prefix, unreadOnly: true, link: "linked" },
						bob,
					)
				).threads.map((thread) => thread.id),
			).toEqual([privateThread]);
			expect(
				(
					await conversations.threads(
						{ folder: "all", q: prefix, limit: 1 },
						carol,
					)
				).threads,
			).toHaveLength(0);
		} finally {
			await db.emailThread.deleteMany({
				where: { id: { in: fixtures.map((fixture) => fixture.id) } },
			});
		}
	});

	it("only the owner grants read access, without delegating writes or forwarding another owner's messages", async () => {
		await sharing.grant(alice, carol);
		expect(
			(await conversations.threads({ folder: "all" }, carol)).threads,
		).toHaveLength(0);
		expect(
			(
				await conversations.threads({ folder: "all", scope: "shared" }, carol)
			).threads.map((entry) => entry.id),
		).toEqual([threadId]);
		const thread = await conversations.thread(threadId, carol);
		expect(thread.canManage).toBe(false);
		expect(thread.messages.map((message) => message.id)).toEqual([
			aliceMessage,
		]);
		await conversations.trashThread(threadId, carol);
		expect(
			(await db.emailMessage.findUniqueOrThrow({ where: { id: aliceMessage } }))
				.deletedAt,
		).toBeNull();
		expect(
			(await conversations.threads({ folder: "all" }, alice)).threads,
		).toHaveLength(1);
		await conversations.restoreThread(threadId, carol);
		await expect(
			conversations.attachmentContent(attachmentId, carol),
		).rejects.toThrow();
		await expect(
			drafts.save(
				{ threadId, to: [], cc: [], bcc: [], subject: "", body: "" },
				carol,
			),
		).rejects.toThrow();
		await sharing.grant(carol, bob);
		expect(
			(await conversations.thread(threadId, bob)).messages.map(
				(message) => message.id,
			),
		).toEqual([bobMessage]);
		await sharing.revoke(carol, bob);
		await sharing.revoke(alice, carol);
		expect(
			(await conversations.threads({ folder: "all", scope: "shared" }, carol))
				.threads,
		).toHaveLength(0);
		await expect(conversations.thread(threadId, carol)).rejects.toThrow();
	});

	it("uses the same permission scope for Agent history and fails closed without an identity", async () => {
		expect(await readMailHistory(db, { companyId }, undefined)).toHaveLength(0);
		const history = await readMailHistory(db, { companyId }, alice);
		expect(history[0]?.messageCount).toBe(1);
		expect(JSON.stringify(history)).not.toContain("BOB PRIVATE");
		await sharing.grant(bob, carol);
		expect((await readMailHistory(db, { companyId }, carol))[0]?.subject).toBe(
			"BOB PRIVATE SUBJECT",
		);
		await sharing.revoke(bob, carol);
		expect(await readMailHistory(db, { companyId }, carol)).toHaveLength(0);
	});

	it("distributes to an unbound customer owner without leaking through mailbox sharing, and retains mail after removing a later binding", async () => {
		expect(await db.mailboxAccount.count({ where: { userId: alice } })).toBe(0);
		const before = await activities.timeline(
			{ companyId, limit: 20, filter: "all" },
			alice,
		);
		expect(JSON.stringify(before)).not.toContain("BOB PRIVATE SUBJECT");
		await sharing.grantMessage(
			bob,
			bobMessage,
			[{ userId: alice, mailboxId: null }],
			true,
		);
		const visible = await activities.timeline(
			{ companyId, limit: 20, filter: "all" },
			alice,
		);
		expect(JSON.stringify(visible)).toContain("BOB PRIVATE SUBJECT");
		const downloaded = await conversations.attachmentContent(
			attachmentId,
			alice,
		);
		expect(Buffer.from(downloaded.content ?? []).toString()).toBe("secret");
		await sharing.grant(alice, carol);
		await expect(
			conversations.attachmentContent(attachmentId, carol),
		).rejects.toThrow();
		await sharing.revoke(alice, carol);
		const account = await db.mailboxAccount.create({
			data: {
				userId: alice,
				provider: "IMAP",
				email: `${run}-later@example.test`,
				enabled: true,
				encryptedPassword: "synthetic",
				status: "IDLE",
			},
		});
		const accounts = new MailAccountsService(
			db,
			{ isConfigured: () => false } as never,
			{} as never,
			{} as never,
			{} as never,
			{} as never,
			{} as never,
		);
		await accounts.disconnect(alice, account.id);
		const disconnected = await db.mailboxAccount.findUniqueOrThrow({
			where: { id: account.id },
		});
		await accounts.deleteAccount(alice, {
			accountId: account.id,
			version: disconnected.version,
		});
		expect(
			await db.emailMessageSync.count({
				where: {
					userId: alice,
					messageId: bobMessage,
					source: "crm-distribution",
					mailboxAccountId: null,
				},
			}),
		).toBe(1);
		expect(
			(await conversations.thread(threadId, alice)).messages.map(
				(message) => message.id,
			),
		).toContain(bobMessage);
		const originalMailbox = await db.mailboxAccount.create({
			data: {
				userId: bob,
				provider: "IMAP",
				email: `${run}-sender@example.test`,
				enabled: true,
				smtpHost: "smtp.example.test",
				encryptedPassword: "synthetic",
			},
		});
		await db.emailMessageSync.updateMany({
			where: { userId: bob, messageId: bobMessage },
			data: { mailboxAccountId: originalMailbox.id },
		});
		await db.mailboxAccountGrant.create({
			data: {
				mailboxAccountId: originalMailbox.id,
				recipientId: alice,
				canRead: true,
				canSend: true,
				canDownload: true,
			},
		});
		const library = new MailLibraryService(db);
		const composer = new MailComposeService(
			db,
			drafts,
			library,
			new MailSettingsService(db, library),
		);
		await expect(
			composer.start(
				startComposeInput.parse({
					mode: "REPLY",
					messageId: bobMessage,
					mailboxAccountId: originalMailbox.id,
				}),
				alice,
			),
		).rejects.toThrow("绑定本人邮箱");
		const ownSender = await db.mailboxAccount.create({
			data: {
				userId: alice,
				provider: "IMAP",
				email: `${run}-personal@example.test`,
				enabled: true,
				smtpHost: "smtp.example.test",
				encryptedPassword: "synthetic",
			},
		});
		const started = await composer.start(
			startComposeInput.parse({
				mode: "REPLY",
				messageId: bobMessage,
				mailboxAccountId: ownSender.id,
			}),
			alice,
		);
		const draft = await db.emailDraft.findUniqueOrThrow({
			where: { id: started.draft.id },
			select: DRAFT_SELECT,
		});
		await expect(
			accounts.selectSender(alice, {
				draftId: draft.id,
				accountId: originalMailbox.id,
				aliasId: null,
				contentVersion: contentVersion(draft),
			}),
		).rejects.toThrow("本人邮箱");
		await db.emailDraft.update({
			where: { id: draft.id },
			data: { senderOwnerId: bob, senderAccountId: originalMailbox.id },
		});
		await expect(drafts.send(draft.id, alice)).rejects.toThrow("本人邮箱");
		await db.emailDraft.delete({ where: { id: draft.id } });
		await db.mailboxAccountGrant.deleteMany({
			where: { mailboxAccountId: originalMailbox.id },
		});
	});
});
