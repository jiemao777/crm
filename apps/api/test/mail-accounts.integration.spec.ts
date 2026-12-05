import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { RESOURCE_ACTIONS } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import {
	contentVersion,
	DRAFT_SELECT,
} from "../src/google/email-draft.service";
import { GmailSyncService } from "../src/google/gmail-sync.service";
import { SyncStateService } from "../src/google/sync-state.service";
import { MailDelivery } from "../src/mail/mail-delivery";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../src/mail/mail-ingestion.service";
import { personalMailWhere } from "../src/mail/mail-personal-state";
import { assertMailboxAccount } from "../src/mail-accounts/mail-account-access";
import { connectMailboxAccountInput } from "../src/mail-accounts/mail-accounts.contracts";
import { MailAccountsService } from "../src/mail-accounts/mail-accounts.service";
import type { ZohoMailDraft } from "../src/zoho/zoho-smtp.service";
import { ZohoMailService } from "../src/zoho/zoho-mail.service";

import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const isolated = true;
const suite = describe;
const namespace = `mail-accounts-${randomUUID()}`;
const ownerId = `${namespace}-owner`;
const recipientId = `${namespace}-recipient`;
const users = [ownerId, recipientId];
const roleId = `${namespace}-role`;
const legacyId = `${namespace}-legacy`;
const accountId = `${namespace}-account`;
const secondId = `${namespace}-second`;
const mailboxId = `${namespace}-zoho`;
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const smtpCalls: ZohoMailDraft[] = [];
const verificationCalls: string[] = [];
const initialInboxStarts: string[] = [];
const tokenCalls: string[] = [];
const ruleCalls: string[] = [];
let agentCalls = 0;
let priorPolicy: { enabled: boolean; version: number } | null;

let organizationCreated = false;
const priorSending = process.env.MAIL_SENDING_ENABLED;
const smtp = {
	async verifyConnection(input: { email: string }) {
		verificationCalls.push(`smtp:${input.email}`);
	},
	async send(_userId: string, draft: ZohoMailDraft) {
		smtpCalls.push(draft);
		return {
			messageId: "synthetic",
			from: "primary@example.test",
			to: draft.to,
			subject: draft.subject,
			accepted: draft.to,
			rejected: [],
		};
	},
};
const tokens = {
	async accessTokenFor(_userId: string, _source: string, oauthId?: string) {
		tokenCalls.push(oauthId ?? "missing");
		return { outcome: "ok", accessToken: oauthId ?? "missing" };
	},
};
const gmail = {
	async profile(token: string) {
		return {
			outcome: "ok",
			data: {
				emailAddress: token.endsWith("-oauth-a")
					? "a@gmail.example.test"
					: "b@gmail.example.test",
				historyId: token.endsWith("-oauth-a") ? "101" : "202",
			},
		};
	},
};
const state = new SyncStateService(guarded);
const ingestion = new MailIngestionService(
	guarded,
	{ async touch() {} } as never,
	{
		async mailReceived() {
			agentCalls++;
		},
		async inquiryChanged() {
			agentCalls++;
		},
	} as never,
	{
		async applyForIncoming(
			_userId: string,
			messageId: string,
			selectedAccountId?: string,
		) {
			ruleCalls.push(`${messageId}:${selectedAccountId}`);
			return {
				blacklisted: false,
				notificationsMuted: false,
				matchedRuleIds: [],
			};
		},
		async applyForOutgoing(
			_userId: string,
			messageId: string,
			selectedAccountId?: string,
		) {
			ruleCalls.push(`${messageId}:${selectedAccountId}`);
			return {
				blacklisted: false,
				notificationsMuted: false,
				matchedRuleIds: [],
			};
		},
	} as never,
);
const gmailSync = new GmailSyncService(
	guarded,
	gmail as never,
	tokens as never,
	state,
	ingestion,
);
const accounts = new MailAccountsService(
	guarded,
	{
		isConfigured: () => true,
		encrypt: () => "synthetic-encrypted-credential",
	} as never,
	{
		async verify(input: { email: string }) {
			verificationCalls.push(`imap:${input.email}`);
			return {
				folders: [
					{
						path: "INBOX",
						kind: "INBOX",
						snapshot: { uidValidity: "1", lastUid: 7 },
					},
				],
			};
		},
		startInitialInboxSync(id: string) {
			initialInboxStarts.push(id);
		},
	} as never,
	smtp as never,
	tokens as never,
	gmail as never,
	gmailSync,
);
const delivery = new MailDelivery(guarded, {} as never);

async function actor<T>(
	userId: string,
	path: string,
	mutation: boolean,
	operation: () => Promise<T>,
) {
	const context = await access.requestContext(userId, path, mutation);
	if (!context)
		throw new Error(
			"This integration fixture requires enabled access controls.",
		);
	return withAccess(context, operation);
}
async function draft(
	senderAccountId: string | null = accountId,
	userId = ownerId,
) {
	return db.emailDraft.create({
		data: {
			userId,
			senderOwnerId: userId === ownerId ? null : ownerId,
			senderAccountId,
			to: [{ email: "customer@example.test", name: null }],
			cc: [],
			bcc: [],
			subject: "Account fixture",
			body: "Frozen content",
		},
		select: DRAFT_SELECT,
	});
}
function incoming(suffix: string): NormalizedMailMessage {
	return {
		rfcMessageId: `${namespace}-${suffix}@example.test`,
		rootMessageId: `${namespace}-${suffix}@example.test`,
		originalRfcMessageId: `${suffix}@original.example.test`,
		subject: "Imported fixture",
		from: { email: "customer@example.test", name: null },
		recipients: [{ email: "primary@example.test", name: null, kind: "to" }],
		body: "History",
		bodyHtml: null,
		sentAt: new Date(),
		direction: "INBOUND",
		providerMessageId: "stable-provider-id",
		folderId: null,
		isRead: false,
		starred: false,
		attachments: [],
	};
}

beforeAll(async () => {
	if (!isolated) return;
	organizationCreated = !(await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	}));
	priorPolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: namespace,
			slug: namespace,
			createdAt: new Date(),
		},
		update: {},
	});
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: RESOURCE_ACTIONS.mail.map((action) => ({
				resource: "mail",
				action,
				scope: "own",
			})),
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
	await db.zohoMailbox.create({
		data: {
			id: mailboxId,
			userId: ownerId,
			email: "legacy@example.test",
			host: "imap.zoho.com",
			encryptedPassword: "synthetic",
		},
	});
	for (const [id, email, legacyDefault] of [
		[legacyId, "legacy@example.test", true],
		[accountId, "primary@example.test", false],
		[secondId, "second@example.test", false],
	] as const) {
		await db.mailboxAccount.create({
			data: {
				id,
				userId: ownerId,
				provider: "ZOHO",
				email,
				legacyDefault,
				legacyZohoMailboxId: legacyDefault ? mailboxId : null,
				imapHost: "imap.zoho.com",
				smtpHost: "smtp.zoho.com",
				encryptedPassword: "synthetic",
			},
		});
	}
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
});
beforeEach(async () => {
	if (!isolated) return;
	process.env.MAIL_SENDING_ENABLED = "true";
	smtpCalls.length = 0;
	verificationCalls.length = 0;
	initialInboxStarts.length = 0;
	tokenCalls.length = 0;
	ruleCalls.length = 0;
	agentCalls = 0;
	await db.mailSendJob.deleteMany({ where: { userId: { in: users } } });
	await db.emailDraft.deleteMany({ where: { userId: { in: users } } });
	await db.mailboxAlias.deleteMany({
		where: { mailboxAccount: { userId: { in: users } } },
	});
	await db.mailboxAccountGrant.deleteMany({
		where: { recipientId: { in: users } },
	});
	await db.accessMailboxGrant.deleteMany({ where: { ownerId, recipientId } });
	await db.mailboxShare.deleteMany({ where: { ownerId, recipientId } });
});
afterEach(() => {
	if (priorSending === undefined) delete process.env.MAIL_SENDING_ENABLED;
	else process.env.MAIL_SENDING_ENABLED = priorSending;
});
afterAll(async () => {
	if (!isolated) return;
	await db.activity.deleteMany({ where: { createdById: { in: users } } });
	await db.emailThread.deleteMany({
		where: { rootMessageId: { startsWith: namespace } },
	});
	await db.accessMailboxGrant.deleteMany({ where: { ownerId, recipientId } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (priorPolicy)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: priorPolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (organizationCreated)
		await db.organization.deleteMany({
			where: { id: WORKSPACE_ID, slug: namespace },
		});
	await db.$disconnect();
});

suite("account-specific mail permissions, sync and snapshots", () => {
	it("fills inbox, sent and custom folders independently and preserves progress on reconnect", async () => {
		const email = `history-${randomUUID()}@example.test`;
		const uids = Array.from({ length: 82 }, (_, i) => i + 1);
		const fetched: Record<string, number[]> = {
			Inbox: [],
			Sent: [],
			inquiry: [],
		};
		const remote: Record<string, number[]> = {
			Inbox: uids,
			Sent: [2, 9, 20],
			inquiry: [2, 6],
		};
		const draftPulls: string[][] = [];
		const credentials = {
			isConfigured: () => true,
			encrypt: () => "test",
			decrypt: () => "test",
		} as never;
		const imap = new ZohoMailService(guarded, credentials, ingestion);
		imap.verify = async () => ({
			folders: [
				{
					path: "Inbox",
					kind: "INBOX",
					snapshot: { uidValidity: "42", lastUid: 82 },
				},
				{
					path: "Sent",
					kind: "SENT",
					snapshot: { uidValidity: "42", lastUid: 20 },
				},
				{
					path: "inquiry",
					kind: "OTHER",
					snapshot: { uidValidity: "42", lastUid: 6 },
				},
			],
		});
		Reflect.set(imap, "client", () => {
			let path = "";
			return {
				connect: async () => {},
				close: () => {},
				mailboxOpen: async (name: string) => {
					path = name;
					return { uidValidity: 42n };
				},
				search: async ({ uid }: { uid: string }) => {
					const [low, high] = uid.split(":");
					return (remote[path] ?? []).filter(
						(id) => id >= Number(low) && (high === "*" || id <= Number(high)),
					);
				},
				async *fetch(ids: number[]) {
					for (const uid of ids) {
						const source = Buffer.from(
							[
								"From: Sender <sender@example.test>",
								`To: ${email}`,
								`Date: Mon, 28 Sep 2026 01:${String(uid % 60).padStart(2, "0")}:00 +0000`,
								`Message-ID: <${namespace}-history-${path}-${path === "Sent" && uid === 9 ? 20 : uid}@example.test>`,
								`Subject: Historical message ${uid}`,
								"",
								"History",
							].join("\r\n"),
						);
						fetched[path]!.push(uid);
						yield { uid, source, size: source.length, flags: new Set() };
					}
				},
			};
		});
		const service = new MailAccountsService(
			guarded,
			credentials,
			imap,
			smtp as never,
			tokens as never,
			gmail as never,
			gmailSync,
			{
				pull: async (owner: string, id: string) => {
					draftPulls.push([owner, id]);
				},
			} as never,
		);
		const input = connectMailboxAccountInput.parse({
			provider: "ZOHO",
			email,
			password: "test-only",
			imapHost: "imap.zoho.com",
			smtpHost: "smtp.zoho.com",
		});
		const result = await actor(ownerId, "mailAccounts.connect", true, () =>
			service.connect(ownerId, input),
		);
		const bound = result.items.find((item) => item.email === email)!;
		const until = Date.now() + 45000;
		let finished = false;
		while (!finished && Date.now() < until) {
			const folder = await db.mailboxAccountFolder.findFirstOrThrow({
				where: { mailboxAccountId: bound.id, kind: "INBOX" },
			});
			finished =
				folder.initialInboxThroughUid === null && folder.lastUid === 82;
			if (!finished) await Bun.sleep(100);
		}
		expect(finished).toBe(true);
		expect(fetched).toEqual({
			Inbox: [...uids].reverse(),
			Sent: [20, 9, 2],
			inquiry: [6, 2],
		});
		expect(
			await db.emailMessageSync.count({
				where: {
					mailboxAccountId: bound.id,
					direction: "OUTBOUND",
					folder: { path: "Sent" },
				},
			}),
		).toBe(3);
		const distinctCopies = await db.emailMessageSync.findMany({
			where: {
				mailboxAccountId: bound.id,
				folder: { path: "Sent" },
				providerMessageId: { in: ["9", "20"] },
			},
			select: {
				providerMessageId: true,
				message: {
					select: {
						rfcMessageId: true,
						originalRfcMessageId: true,
						subject: true,
					},
				},
			},
			orderBy: { providerMessageId: "asc" },
		});
		expect(distinctCopies.map((copy) => copy.message.subject)).toEqual([
			"Historical message 20",
			"Historical message 9",
		]);
		expect(distinctCopies[1]?.message.originalRfcMessageId).toBe(
			`${namespace}-history-sent-20@example.test`.toLowerCase(),
		);
		expect(
			await db.emailMessageSync.count({
				where: {
					mailboxAccountId: bound.id,
					inbox: false,
					folder: { path: "inquiry" },
				},
			}),
		).toBe(2);
		expect(
			await db.emailMessageSync.count({
				where: { mailboxAccountId: bound.id, inbox: true },
			}),
		).toBe(82);
		expect(ruleCalls).toHaveLength(0);
		expect(agentCalls).toBe(0);
		await actor(ownerId, "mailAccounts.connect", true, () =>
			service.connect(ownerId, {
				...input,
				accountId: bound.id,
				version: bound.version,
			}),
		);
		expect(draftPulls).toEqual([[ownerId, bound.id]]);
		expect(
			await db.mailboxAccountFolder.count({
				where: {
					mailboxAccountId: bound.id,
					initialInboxThroughUid: { not: null },
				},
			}),
		).toBe(0);
	}, 60000);
	const emptyAccount = () =>
		db.mailboxAccount.create({
			data: {
				userId: ownerId,
				provider: "IMAP",
				email: `${randomUUID()}@example.test`,
				enabled: false,
				status: "NEEDS_RECONNECT",
				folders: { create: { kind: "INBOX", path: "INBOX" } },
			},
		});
	const remove = (id: string, version = 0, userId = ownerId) =>
		actor(userId, "mailAccounts.deleteAccount", true, () =>
			accounts.deleteAccount(userId, { accountId: id, version }),
		);
	it("deletes only the disconnected empty binding and its empty folders", async () => {
		const account = await emptyAccount();
		expect(await remove(account.id)).toEqual({ deleted: true });
		expect(
			await db.mailboxAccount.findUnique({ where: { id: account.id } }),
		).toBeNull();
		expect(
			await db.mailboxAccountFolder.count({
				where: { mailboxAccountId: account.id },
			}),
		).toBe(0);
		expect(await db.mailboxAccount.count({ where: { id: accountId } })).toBe(1);
	});
	it("rejects other owners, connected credentials, stale versions and legacy bindings", async () => {
		const account = await emptyAccount();
		await expect(remove(account.id, 0, recipientId)).rejects.toThrow();
		await expect(remove(account.id, 1)).rejects.toThrow("邮箱状态已改变");
		await db.mailboxAccount.update({
			where: { id: account.id },
			data: { encryptedPassword: "synthetic" },
		});
		await expect(remove(account.id)).rejects.toThrow("请先断开邮箱");
		await db.mailboxAccount.update({
			where: { id: account.id },
			data: { encryptedPassword: null, legacyDefault: true },
		});
		await expect(remove(account.id)).rejects.toThrow("旧版账号");
		expect(
			await db.mailboxAccountFolder.count({
				where: { mailboxAccountId: account.id },
			}),
		).toBe(1);
		await db.mailboxAccount.delete({ where: { id: account.id } });
	});
	it("retains bindings with unscoped settings and default sender references", async () => {
		const account = await emptyAccount();
		const quick = await db.mailQuickText.create({
			data: {
				userId: recipientId,
				mailboxAccountId: account.id,
				name: "linked",
				content: "synthetic",
			},
		});
		await expect(remove(account.id)).rejects.toThrow("关联记录");
		await db.mailQuickText.delete({ where: { id: quick.id } });
		await db.mailPreference.create({
			data: {
				userId: ownerId,
				settings: { defaultSenderMailboxAccountId: account.id },
			},
		});
		await expect(remove(account.id)).rejects.toThrow("关联记录");
		await db.mailPreference.delete({ where: { userId: ownerId } });
		await remove(account.id);
	});
	it("retains actual mail copies after disconnect", async () => {
		await actor(ownerId, "mailAccounts.disconnect", true, () =>
			accounts.disconnect(ownerId, secondId),
		);
		await (
			await ingestion.forMailbox({
				source: "zoho",
				userId: ownerId,
				mailboxAddress: "second@example.test",
				mailboxAccountId: secondId,
				autoCreate: false,
				skipRules: true,
				skipAutomation: true,
			})
		).ingest(incoming("delete-protected"));
		const account = await db.mailboxAccount.findUniqueOrThrow({
			where: { id: secondId },
		});
		await expect(remove(secondId, account.version)).rejects.toThrow("关联记录");
		expect(
			await db.emailMessageSync.count({
				where: { mailboxAccountId: secondId },
			}),
		).toBeGreaterThan(0);
		await db.mailboxAccount.update({
			where: { id: secondId },
			data: { enabled: true, status: "IDLE", encryptedPassword: "synthetic" },
		});
	});
	it("shares read state across the actor's account copies but isolates delegated readers and revoked access", async () => {
		const message = incoming("two-account-read-state");
		const ingest = async (id: string) =>
			actor(ownerId, "mailAccounts.syncNow", true, async () =>
				(
					await ingestion.forMailbox({
						source: "zoho",
						userId: ownerId,
						mailboxAddress:
							id === accountId ? "primary@example.test" : "second@example.test",
						mailboxAccountId: id,
						autoCreate: false,
						skipRules: true,
						skipAutomation: true,
					})
				).ingest(message),
			);
		const first = await ingest(accountId);
		await ingest(secondId);
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId,
				recipientId,
				version: 0,
				canRead: true,
				canSend: false,
				canDownload: false,
			}),
		);
		const conversations = new ConversationService(
			guarded,
			{} as never,
			new ActivityStampService(guarded),
		);
		const unread = (id: string) =>
			actor(ownerId, "google.threads", false, () =>
				guarded.emailMessage.count({
					where: {
						id: first.messageId,
						syncs: { some: { mailboxAccountId: id } },
						...personalMailWhere(ownerId, "unread"),
					},
				}),
			);
		expect(await unread(accountId)).toBe(1);
		expect(await unread(secondId)).toBe(1);
		await actor(recipientId, "google.markThreadRead", true, () =>
			conversations.markThreadRead(first.threadId, true, recipientId),
		);
		expect(await unread(accountId)).toBe(1);
		expect(await unread(secondId)).toBe(1);
		expect(
			await db.mailPersonalState.findUniqueOrThrow({
				where: {
					userId_messageId: { userId: recipientId, messageId: first.messageId },
				},
			}),
		).toMatchObject({ isRead: true });
		await actor(ownerId, "google.markThreadRead", true, () =>
			conversations.markThreadRead(first.threadId, true, ownerId),
		);
		expect(await unread(accountId)).toBe(0);
		expect(await unread(secondId)).toBe(0);
		await actor(ownerId, "google.markThreadRead", true, () =>
			conversations.markThreadRead(first.threadId, false, ownerId),
		);
		expect(await unread(accountId)).toBe(1);
		expect(await unread(secondId)).toBe(1);
		const before = await db.mailPersonalState.findUniqueOrThrow({
			where: {
				userId_messageId: { userId: recipientId, messageId: first.messageId },
			},
		});
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId,
				recipientId,
				version: 1,
				canRead: false,
				canSend: false,
				canDownload: false,
			}),
		);
		await expect(
			actor(recipientId, "google.markThreadRead", true, () =>
				conversations.markThreadRead(first.threadId, false, recipientId),
			),
		).rejects.toThrow();
		expect(
			await db.mailPersonalState.findUniqueOrThrow({
				where: {
					userId_messageId: { userId: recipientId, messageId: first.messageId },
				},
			}),
		).toEqual(before);
		expect(verificationCalls).toEqual([]);
		expect(smtpCalls).toEqual([]);
	});
	it("rejects verified aliases from another account and aliases revoked after draft selection", async () => {
		const alias = await db.mailboxAlias.create({
			data: {
				mailboxAccountId: accountId,
				email: "verified-alias@example.test",
				displayName: "Verified",
				verifiedAt: new Date(),
			},
		});
		const original = await draft(null, ownerId);
		await expect(
			actor(ownerId, "mailAccounts.selectSender", true, () =>
				accounts.selectSender(ownerId, {
					draftId: original.id,
					accountId: secondId,
					aliasId: alias.id,
					contentVersion: contentVersion(original),
				}),
			),
		).rejects.toThrow();
		expect(
			await db.emailDraft.findUniqueOrThrow({
				where: { id: original.id },
				select: DRAFT_SELECT,
			}),
		).toEqual(original);
		await actor(ownerId, "mailAccounts.selectSender", true, () =>
			accounts.selectSender(ownerId, {
				draftId: original.id,
				accountId,
				aliasId: alias.id,
				contentVersion: contentVersion(original),
			}),
		);
		const selected = await db.emailDraft.findUniqueOrThrow({
			where: { id: original.id },
			select: DRAFT_SELECT,
		});
		await db.mailboxAlias.update({
			where: { id: alias.id },
			data: { verifiedAt: null, version: { increment: 1 } },
		});
		const attemptsBefore = await db.emailSendAttempt.count({
			where: { draftId: original.id },
		});
		await expect(
			actor(ownerId, "google.sendDraft", true, () =>
				guarded.$transaction((tx) =>
					delivery.claim(
						tx,
						{
							...selected,
							attachments: [],
							contentVersion: contentVersion(selected),
						},
						"verified-alias@example.test",
					),
				),
			),
		).rejects.toThrow();
		expect(
			await db.emailSendAttempt.count({ where: { draftId: original.id } }),
		).toBe(attemptsBefore);
		expect(
			await db.emailDraft.findUniqueOrThrow({
				where: { id: original.id },
				select: DRAFT_SELECT,
			}),
		).toEqual(selected);
		expect(verificationCalls).toEqual([]);
		expect(smtpCalls).toEqual([]);
	});

	it("maps mixed-case legacy identities without guessing folders or changing copy state", async () => {
		const cases = [
			{
				name: "upper-zoho",
				source: "zoho",
				address: "LEGACY@EXAMPLE.TEST",
				from: "buyer@example.test",
				mapped: true,
			},
			{
				name: "null-zoho",
				source: "zoho",
				address: null,
				from: "buyer@example.test",
				mapped: true,
			},
			{
				name: "upper-smtp",
				source: "crm-smtp",
				address: "LEGACY@EXAMPLE.TEST",
				from: "LEGACY@EXAMPLE.TEST",
				mapped: true,
			},
			{
				name: "other-address",
				source: "zoho",
				address: "other@example.test",
				from: "buyer@example.test",
				mapped: false,
			},
			{
				name: "other-sender",
				source: "crm-smtp",
				address: null,
				from: "other@example.test",
				mapped: false,
			},
			{
				name: "already-mapped",
				source: "zoho",
				address: "legacy@example.test",
				from: "buyer@example.test",
				mapped: false,
				account: secondId,
			},
		];
		const snapshots = [];
		for (const entry of cases) {
			const result = await actor(
				ownerId,
				"mailAccounts.syncNow",
				true,
				async () =>
					(
						await ingestion.forMailbox({
							userId: ownerId,
							source: "zoho",
							mailboxAddress: "legacy@example.test",
							autoCreate: false,
							skipRules: true,
							skipAutomation: true,
						})
					).ingest({ ...incoming(entry.name), providerMessageId: "41" }),
			);
			await db.emailMessage.update({
				where: { id: result.messageId },
				data: { fromEmail: entry.from },
			});
			const copy = await db.emailMessageSync.findFirstOrThrow({
				where: { messageId: result.messageId, userId: ownerId },
			});
			const before = await db.emailMessageSync.update({
				where: { id: copy.id },
				data: {
					source: entry.source,
					mailboxAddress: entry.address,
					mailboxAccountId: entry.account ?? null,
					providerMissingAt: new Date("2026-10-01T00:00:00Z"),
				},
			});
			snapshots.push({ entry, before });
		}
		await actor(ownerId, "mailAccounts.list", false, () =>
			accounts.ensureLegacy(ownerId),
		);
		for (const { entry, before } of snapshots) {
			const after = await db.emailMessageSync.findUniqueOrThrow({
				where: { id: before.id },
			});
			expect(after).toEqual({
				...before,
				mailboxAccountId: entry.mapped ? legacyId : before.mailboxAccountId,
			});
			expect(after.folderId).toBeNull();
			expect(after.source).toBe(entry.source);
		}
		await actor(ownerId, "mailAccounts.list", false, () =>
			accounts.ensureLegacy(ownerId),
		);
		for (const { entry, before } of snapshots) {
			expect(
				await db.emailMessageSync.findUniqueOrThrow({
					where: { id: before.id },
				}),
			).toEqual({
				...before,
				mailboxAccountId: entry.mapped ? legacyId : before.mailboxAccountId,
			});
		}
		expect(verificationCalls).toEqual([]);
		expect(smtpCalls).toEqual([]);
	});

	it("associates only legacy null copies without changing provider cursors and prevents grant fallback", async () => {
		await db.accessMailboxGrant.create({
			data: {
				ownerId,
				recipientId,
				canRead: true,
				canSend: true,
				canDownload: true,
			},
		});
		const old = await actor(ownerId, "mailAccounts.syncNow", true, async () =>
			(
				await ingestion.forMailbox({
					userId: ownerId,
					source: "zoho",
					mailboxAddress: "legacy@example.test",
					autoCreate: false,
					skipRules: true,
					skipAutomation: true,
				})
			).ingest({
				...incoming("legacy-null-copy"),
				providerMessageId: "legacy-provider-id",
			}),
		);
		const copy = await db.emailMessageSync.findFirstOrThrow({
			where: { messageId: old.messageId, userId: ownerId },
		});
		expect(copy.mailboxAccountId).toBeNull();
		await actor(ownerId, "mailAccounts.list", false, () =>
			accounts.list(ownerId),
		);
		const migrated = await db.emailMessageSync.findUniqueOrThrow({
			where: { id: copy.id },
		});
		expect(migrated.mailboxAccountId).toBe(legacyId);
		expect(migrated.source).toBe("zoho");
		expect(migrated.providerMessageId).toBe("legacy-provider-id");
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId: legacyId,
				recipientId,
				version: 0,
				canRead: false,
				canSend: false,
				canDownload: false,
			}),
		);
		expect(
			await actor(recipientId, "google.threads", false, () =>
				guarded.emailMessage.count({ where: { id: old.messageId } }),
			),
		).toBe(0);
	});
	it("connects multiple accounts through IMAP/SMTP substitutes without inheriting legacy grants or exposing secrets", async () => {
		await db.accessMailboxGrant.create({
			data: {
				ownerId,
				recipientId,
				canRead: true,
				canSend: true,
				canDownload: true,
			},
		});
		for (const email of ["new-a@example.test", "new-b@example.test"]) {
			const result = await actor(ownerId, "mailAccounts.connect", true, () =>
				accounts.connect(
					ownerId,
					connectMailboxAccountInput.parse({
						provider: "IMAP",
						email,
						password: "synthetic-test-only",
						imapHost: "imap.example.test",
						smtpHost: "smtp.example.test",
					}),
				),
			);
			const added = result.items.find((item) => item.email === email);
			expect(added?.initialInboxSync).toBe(true);
			expect(initialInboxStarts).toContain(added!.id);
			expect(
				await db.mailboxAccountFolder.findFirst({
					where: { mailboxAccountId: added!.id, kind: "INBOX" },
					select: { lastUid: true, initialInboxThroughUid: true },
				}),
			).toEqual({ lastUid: 7, initialInboxThroughUid: 7 });
			expect(added?.legacyDefault).toBe(false);
			expect(added?.canSend).toBe(true);
			expect(JSON.stringify(result)).not.toContain(
				"synthetic-encrypted-credential",
			);
		}
		expect(verificationCalls).toEqual([
			"imap:new-a@example.test",
			"smtp:new-a@example.test",
			"imap:new-b@example.test",
			"smtp:new-b@example.test",
		]);
		const shared = await actor(recipientId, "mailAccounts.list", false, () =>
			accounts.list(recipientId),
		);
		expect(shared.items.map((item) => item.id)).toEqual([legacyId]);
	});
	it("limits old owner-level read/send/download grants to the migrated legacy account", async () => {
		await db.accessMailboxGrant.create({
			data: {
				ownerId,
				recipientId,
				canRead: true,
				canSend: true,
				canDownload: true,
			},
		});
		for (const operation of ["read", "send", "download"] as const) {
			expect(
				(
					await actor(
						recipientId,
						`mailAccounts.${operation}`,
						operation === "send",
						() =>
							assertMailboxAccount(guarded, recipientId, legacyId, operation),
					)
				).id,
			).toBe(legacyId);
			await expect(
				actor(
					recipientId,
					`mailAccounts.${operation}`,
					operation === "send",
					() =>
						assertMailboxAccount(guarded, recipientId, accountId, operation),
				),
			).rejects.toThrow();
		}
	});
	it("an account read-only grant overrides legacy download/send rights and its tombstone prevents fallback", async () => {
		const auditWhere = {
			actorId: ownerId,
			targetId: `${legacyId}:${recipientId}`,
		};
		const baseline = await db.accessAudit.findMany({
			where: auditWhere,
			select: { id: true },
		});
		await db.accessMailboxGrant.create({
			data: {
				ownerId,
				recipientId,
				canRead: true,
				canSend: true,
				canDownload: true,
			},
		});
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId: legacyId,
				recipientId,
				version: 0,
				canRead: true,
				canSend: false,
				canDownload: false,
			}),
		);
		expect(
			(
				await actor(recipientId, "mailAccounts.list", false, () =>
					accounts.list(recipientId),
				)
			).items[0]?.canDownload,
		).toBe(false);
		await expect(
			actor(recipientId, "google.sendDraft", true, () =>
				assertMailboxAccount(guarded, recipientId, legacyId, "send"),
			),
		).rejects.toThrow();
		await expect(
			actor(recipientId, "google.attachment", false, () =>
				assertMailboxAccount(guarded, recipientId, legacyId, "download"),
			),
		).rejects.toThrow();
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId: legacyId,
				recipientId,
				version: 1,
				canRead: false,
				canSend: false,
				canDownload: false,
			}),
		);
		await expect(
			actor(recipientId, "mailAccounts.list", false, () =>
				assertMailboxAccount(guarded, recipientId, legacyId, "read"),
			),
		).rejects.toThrow();
		const row = await db.mailboxAccountGrant.findUnique({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: legacyId,
					recipientId,
				},
			},
		});
		expect(row?.version).toBe(2);
		expect(
			await db.accessAudit.count({
				where: auditWhere,
			}),
		).toBe(baseline.length + 2);
		const changes = await db.accessAudit.findMany({
			where: {
				...auditWhere,
				id: { notIn: baseline.map((audit) => audit.id) },
			},
			orderBy: { createdAt: "asc" },
		});
		expect(changes.map((audit) => audit.after)).toEqual([
			{ canRead: true, canSend: false, canDownload: false },
			{ canRead: false, canSend: false, canDownload: false },
		]);
	});
	it("selects an explicitly delegated account and freezes its verified alias and SMTP identity", async () => {
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId,
				recipientId,
				version: 0,
				canRead: true,
				canSend: true,
				canDownload: false,
			}),
		);
		const added = await actor(ownerId, "mailAccounts.addAlias", true, () =>
			accounts.addAlias(ownerId, {
				accountId,
				email: "alias@example.test",
				displayName: "Export team",
			}),
		);
		const original = await draft(null, recipientId);
		await expect(
			actor(recipientId, "mailAccounts.selectSender", true, () =>
				accounts.selectSender(recipientId, {
					draftId: original.id,
					accountId,
					aliasId: added.id,
					contentVersion: contentVersion(original),
				}),
			),
		).rejects.toThrow();
		await actor(ownerId, "mailAccounts.requestAliasVerification", true, () =>
			accounts.requestAliasVerification(ownerId, {
				accountId,
				aliasId: added.id,
			}),
		);
		const code = smtpCalls[0]?.body.match(/\b\d{6}\b/)?.[0];
		expect(code).toBeDefined();
		if (!code) throw new Error("Synthetic alias verification code missing.");
		await actor(ownerId, "mailAccounts.verifyAlias", true, () =>
			accounts.verifyAlias(ownerId, {
				accountId,
				aliasId: added.id,
				code,
			}),
		);
		const changed = await actor(
			recipientId,
			"mailAccounts.selectSender",
			true,
			() =>
				accounts.selectSender(recipientId, {
					draftId: original.id,
					accountId,
					aliasId: added.id,
					contentVersion: contentVersion(original),
				}),
		);
		expect(changed.senderAccountId).toBe(accountId);
		expect(changed.senderOwnerId).toBe(ownerId);
		expect(changed.contentVersion).not.toBe(contentVersion(original));
		const row = await db.emailDraft.findUniqueOrThrow({
			where: { id: original.id },
			select: DRAFT_SELECT,
		});
		const claimed = await actor(recipientId, "google.sendDraft", true, () =>
			guarded.$transaction((tx) =>
				delivery.claim(
					tx,
					{ ...row, attachments: [], contentVersion: contentVersion(row) },
					"alias@example.test",
				),
			),
		);
		expect(claimed.snapshot.senderAccountId).toBe(accountId);
		expect(claimed.snapshot.senderAliasId).toBe(added.id);
		expect(claimed.snapshot.actualFrom).toBe("alias@example.test");
		expect(claimed.snapshot.fromName).toBe("Export team");
		expect(claimed.mailbox?.host).toBe("smtp.zoho.com");
		expect(smtpCalls).toHaveLength(1);
	});
	it("blocks old draft sends after account revocation and blocks sender changes on scheduled drafts", async () => {
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId,
				recipientId,
				version: 0,
				canRead: true,
				canSend: true,
				canDownload: true,
			}),
		);
		const old = await draft(accountId, recipientId);
		await actor(ownerId, "mailAccounts.saveGrant", true, () =>
			accounts.saveGrant(ownerId, {
				accountId,
				recipientId,
				version: 1,
				canRead: false,
				canSend: false,
				canDownload: false,
			}),
		);
		await expect(
			actor(recipientId, "google.sendDraft", true, () =>
				guarded.$transaction((tx) =>
					delivery.claim(tx, {
						...old,
						attachments: [],
						contentVersion: contentVersion(old),
					}),
				),
			),
		).rejects.toThrow();
		expect(
			await db.emailSendAttempt.count({ where: { draftId: old.id } }),
		).toBe(0);
		const own = await draft();
		await db.mailSendJob.create({
			data: {
				userId: ownerId,
				draftId: own.id,
				scheduledAt: new Date(Date.now() + 60_000),
				contentVersion: contentVersion(own),
				attachmentIds: [],
				expectedSender: "primary@example.test",
				permissions: {},
			},
		});
		await expect(
			actor(ownerId, "mailAccounts.selectSender", true, () =>
				accounts.selectSender(ownerId, {
					draftId: own.id,
					accountId: secondId,
					aliasId: null,
					contentVersion: contentVersion(own),
				}),
			),
		).rejects.toThrow("Cancel the scheduled send");
		await expect(
			actor(ownerId, "google.chooseSender", true, () =>
				access.chooseSender(ownerId, {
					draftId: own.id,
					ownerId,
					contentVersion: contentVersion(own),
				}),
			),
		).rejects.toThrow("Cancel the scheduled send");
		expect(
			(await db.emailDraft.findUnique({ where: { id: own.id } }))
				?.senderAccountId,
		).toBe(accountId);
	});
	it("maintains two Gmail OAuth identities and cursors while both accounts remain read-only", async () => {
		for (const suffix of ["a", "b"])
			await db.account.create({
				data: {
					id: `${namespace}-oauth-${suffix}`,
					userId: ownerId,
					providerId: "google",
					accountId: `google-subject-${suffix}`,
					scope: "https://www.googleapis.com/auth/gmail.readonly",
				},
			});
		await actor(ownerId, "mailAccounts.list", false, () =>
			accounts.reconcileGoogle(ownerId),
		);
		const gmailAccounts = await db.mailboxAccount.findMany({
			where: { userId: ownerId, provider: "GMAIL" },
			orderBy: { email: "asc" },
		});
		expect(gmailAccounts.map((item) => item.email)).toEqual([
			"a@gmail.example.test",
			"b@gmail.example.test",
		]);
		for (const account of gmailAccounts) {
			const sync = await db.mailboxSync.findFirstOrThrow({
				where: { mailboxAccountId: account.id },
			});
			const outcome = await actor(ownerId, "mailAccounts.syncNow", true, () =>
				gmailSync.sync(sync),
			);
			expect(outcome.status).toBe("synced");
			const stored = await db.mailboxSync.findUniqueOrThrow({
				where: { id: sync.id },
			});
			if (!stored.cursor) throw new Error("Synthetic Gmail cursor missing.");
			expect(JSON.parse(stored.cursor).mailbox).toBe(account.email);
			expect(stored.source).toBe(`gmail:${account.id}`);
			expect(account.legacyDefault).toBe(false);
			await expect(
				actor(ownerId, "google.sendDraft", true, () =>
					assertMailboxAccount(guarded, ownerId, account.id, "send"),
				),
			).rejects.toThrow("cannot send");
		}
		expect(tokenCalls).toEqual([
			`${namespace}-oauth-a`,
			`${namespace}-oauth-b`,
			`${namespace}-oauth-a`,
			`${namespace}-oauth-b`,
		]);
	});
	it("imports through the guarded actor path with original RFC/source identity and no rules or automation by default", async () => {
		const normalized = incoming("import");
		const write = () =>
			actor(ownerId, "mailImport.upload", true, async () =>
				(
					await ingestion.forMailbox({
						source: "import",
						userId: ownerId,
						mailboxAccountId: accountId,
						mailboxAddress: "primary@example.test",
						autoCreate: false,
					})
				).ingest(normalized),
			);
		const result = await write();
		expect(result.status).toBe("written");
		const message = await db.emailMessage.findUniqueOrThrow({
			where: { id: result.messageId },
			include: { syncs: true },
		});
		expect(message.originalRfcMessageId).toBe(
			normalized.originalRfcMessageId ?? null,
		);
		expect(message.syncs[0]?.source).toBe(`import:${accountId}`);
		expect(message.gmailMessageId).toBeNull();
		expect(message.zohoMessageId).toBeNull();
		normalized.providerMessageId = "replacement-must-not-overwrite";
		expect((await write()).status).toBe("existing");
		expect(
			(
				await db.emailMessageSync.findFirst({
					where: { messageId: result.messageId },
				})
			)?.providerMessageId,
		).toBe("stable-provider-id");
		expect(ruleCalls).toHaveLength(0);
		expect(agentCalls).toBe(0);
	});
	it("keeps account folder copies distinct and applies personal rules once per newly added account copy", async () => {
		const folders = [];
		for (const path of ["INBOX", "Archive"])
			folders.push(
				await db.mailboxAccountFolder.create({
					data: {
						mailboxAccountId: accountId,
						path,
						kind: path === "INBOX" ? "INBOX" : "OTHER",
					},
				}),
			);
		const normalized = incoming("folders");
		const write = (folderId: string) =>
			actor(ownerId, "mailAccounts.syncNow", true, async () =>
				(
					await ingestion.forMailbox({
						source: "zoho",
						userId: ownerId,
						mailboxAccountId: accountId,
						mailboxAddress: "primary@example.test",
						autoCreate: false,
						skipAutomation: true,
					})
				).ingest({ ...normalized, folderId }),
			);
		const firstFolder = folders[0],
			secondFolder = folders[1];
		if (!firstFolder || !secondFolder)
			throw new Error("Synthetic IMAP folders missing.");
		const first = await write(firstFolder.id);
		await write(secondFolder.id);
		await write(secondFolder.id);
		const copies = await db.emailMessageSync.findMany({
			where: { messageId: first.messageId },
			orderBy: { source: "asc" },
		});
		expect(copies).toHaveLength(2);
		expect(new Set(copies.map((copy) => copy.folderId))).toEqual(
			new Set(folders.map((folder) => folder.id)),
		);
		expect(
			copies.every(
				(copy) => copy.source === `zoho:${accountId}:${copy.folderId}`,
			),
		).toBe(true);
		expect(ruleCalls).toHaveLength(2);
		expect(agentCalls).toBe(0);
	});
});
