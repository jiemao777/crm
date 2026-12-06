import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import {
	downloadableMailMessages,
	legacyMailboxMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
import {
	distributePilotItem,
	type PilotItem,
} from "../src/mail/mail-distribution-pilot";
import {
	pilotItemsFromPreview,
	pilotPlanHash,
	rollbackPilotBatch,
	rollbackPilotItem,
	runPilotBatch,
} from "../src/mail/mail-distribution-pilot-batch";
import {
	countMailFolders,
	listMailThreads,
	mailListScope,
} from "../src/mail/mail-list";
import { setPersonalMessagePin as pinMessage } from "../src/mail/mail-personal-state";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { MailWorkService } from "../src/mail-work/mail-work.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const prefix = `mail-actions-${randomUUID()}`;
const actor = `${prefix}-actor`;
const recipient = `${prefix}-recipient`;
const second = `${prefix}-second`;
const unbound = `${prefix}-unbound`;
const disabled = `${prefix}-disabled`;
const foreign = `${prefix}-foreign`;
const users = [actor, recipient, second, unbound, disabled, foreign];
const scoped = scopedDatabase(db, currentAccess);
async function request<T>(
	userId: string,
	path: string,
	mutation: boolean,
	operation: () => Promise<T>,
) {
	const context = await new AccessService(db).requestContext(
		userId,
		path,
		mutation,
	);
	if (!context) throw Error("Missing access context");
	return withAccess(context, operation);
}
const service = new MailSharingService(scoped);
const sharing = {
	distributionOptions: (userId: string, messageId: string) =>
		request(userId, "mailSharing.distributionOptions", false, () =>
			service.distributionOptions(userId, messageId),
		),
	grantMessage: (
		userId: string,
		messageId: string,
		recipients: { userId: string; mailboxId: string | null }[],
		markRead = false,
	) =>
		request(userId, "mailSharing.grantMessage", true, () =>
			service.grantMessage(userId, messageId, recipients, markRead),
		),
};
const setPersonalMessagePin = (
	_db: typeof db,
	userId: string,
	messageId: string,
	pinned: boolean,
) =>
	request(userId, "google.setMessagePinned", true, () =>
		pinMessage(scoped, userId, messageId, pinned),
	);
let messageId = "";
let siblingId = "";
let threadId = "";
let mailboxId = "";
let secondMailboxId = "";

beforeAll(async () => {
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test`, emailVerified: true },
		});
		if (id !== foreign) await ensureWorkspaceMembership(id);
		if (id !== unbound) {
			const account = await db.mailboxAccount.create({
				data: { userId: id, provider: "IMAP", email: `${id}@example.test` },
			});
			if (id === recipient) mailboxId = account.id;
			if (id === second) secondMailboxId = account.id;
		}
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
	for (const userId of [recipient, second])
		await db.accessMember.create({ data: { userId, roleIds: [prefix] } });
	await db.user.update({
		where: { id: disabled },
		data: { disabledAt: new Date() },
	});
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: prefix,
			subject: "Mail action fixture",
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	threadId = thread.id;
	for (let index = 0; index < 2; index++) {
		const message = await db.emailMessage.create({
			data: {
				threadId,
				rfcMessageId: `${prefix}-${index}`,
				syncedByUserId: actor,
				direction: "OUTBOUND",
				fromEmail: "fixture@example.test",
				recipients: [],
				subject: "Mail action fixture",
				body: `Fixture message ${index}`,
				sentAt: new Date(Date.now() + index * 1000),
				isRead: true,
				starred: true,
			},
		});
		if (index === 1) messageId = message.id;
		else siblingId = message.id;
	}
});

afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: threadId } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: prefix } });
	await db.$disconnect();
});

test("pin persists separately from read/star flags and only affects the selected message and user", async () => {
	await setPersonalMessagePin(db, actor, messageId, true);
	await setPersonalMessagePin(db, actor, messageId, true);
	const state = await db.mailPersonalState.findUniqueOrThrow({
		where: { userId_messageId: { userId: actor, messageId } },
	});
	expect([state.pinned, state.starred, state.isRead]).toEqual([
		true,
		true,
		true,
	]);
	expect(
		await db.mailPersonalState.count({ where: { messageId: siblingId } }),
	).toBe(0);
	const list = await listMailThreads(db, { folder: "all" }, actor);
	expect(list.threads[0]?.latest?.pinned).toBe(true);
	await expect(
		setPersonalMessagePin(db, recipient, messageId, true),
	).rejects.toThrow();
	await setPersonalMessagePin(db, actor, messageId, false);
	expect(
		(
			await db.mailPersonalState.findUniqueOrThrow({
				where: { userId_messageId: { userId: actor, messageId } },
			})
		).starred,
	).toBe(true);
});

test("distribution includes unbound members, filters disabled/foreign members and rejects stale recipients atomically", async () => {
	const options = await sharing.distributionOptions(actor, messageId);
	expect(options.members.map((row) => row.id).sort()).toEqual(
		[recipient, second, unbound].sort(),
	);
	await request(actor, "mailSharing.distributionOptions", false, async () => {
		await service.distributionOptions(actor, messageId);
		expect(
			await scoped.mailboxAccount.count({ where: { userId: recipient } }),
		).toBe(0);
	});
	await expect(
		sharing.distributionOptions(recipient, messageId),
	).rejects.toThrow();
	await expect(
		sharing.grantMessage(actor, messageId, [
			{ userId: recipient, mailboxId },
			{ userId: unbound, mailboxId: secondMailboxId },
		]),
	).rejects.toThrow();
	await expect(
		sharing.grantMessage(actor, messageId, [
			{ userId: disabled, mailboxId: null },
		]),
	).rejects.toThrow();
	await expect(
		sharing.grantMessage(actor, messageId, [
			{ userId: foreign, mailboxId: null },
		]),
	).rejects.toThrow();
	expect(await db.mailDistribution.count()).toBe(0);
	expect(
		await db.emailMessageSync.count({ where: { source: "crm-distribution" } }),
	).toBe(0);
});

test("multi-member distribution creates one local inbox copy per member, preserves attachments, and grants no sibling/thread or mailbox access", async () => {
	await db.emailAttachment.create({
		data: {
			messageId,
			filename: "fixture.txt",
			content: Buffer.from("fixture"),
			size: 7,
		},
	});
	const input = [
		{ userId: recipient, mailboxId },
		{ userId: second, mailboxId: secondMailboxId },
	];
	expect(await sharing.grantMessage(actor, messageId, input)).toEqual({
		delivered: 2,
		alreadyDelivered: 0,
	});
	expect(await sharing.grantMessage(actor, messageId, input)).toEqual({
		delivered: 0,
		alreadyDelivered: 2,
	});
	expect(await db.mailDistribution.count()).toBe(2);
	expect(
		await db.accessAudit.count({ where: { action: "mail.distribute" } }),
	).toBe(2);
	expect(await db.mailboxShare.count()).toBe(0);
	const readable = await db.emailMessage.findMany({
		where: { threadId, ...readableMailMessages(recipient) },
		select: { id: true, attachments: { select: { filename: true } } },
	});
	expect(readable.map((row) => row.id)).toEqual([messageId]);
	expect(readable[0]?.attachments[0]?.filename).toBe("fixture.txt");
	await db.mailboxShare.create({
		data: { ownerId: recipient, recipientId: unbound },
	});
	await db.mailboxAccountGrant.create({
		data: {
			mailboxAccountId: mailboxId,
			recipientId: unbound,
			canRead: true,
			canDownload: true,
		},
	});
	expect(
		await db.emailMessage.count({
			where: { id: messageId, ...readableMailMessages(unbound) },
		}),
	).toBe(0);
	expect(
		await db.emailMessage.count({
			where: {
				id: messageId,
				...downloadableMailMessages(unbound, [recipient]),
			},
		}),
	).toBe(0);
	await db.emailMessageSync.updateMany({
		where: { messageId, userId: recipient, source: "crm-distribution" },
		data: { mailboxAccountId: null, mailboxAddress: null },
	});
	expect(
		await db.emailMessage.count({
			where: { id: messageId, ...readableMailMessages(recipient) },
		}),
	).toBe(1);
	expect(
		await db.emailMessage.count({
			where: { id: messageId, ...legacyMailboxMessages(recipient) },
		}),
	).toBe(0);
	expect(
		await db.emailMessage.count({
			where: { id: messageId, ...readableMailMessages(unbound) },
		}),
	).toBe(0);
	expect(
		await db.emailMessage.count({
			where: {
				id: messageId,
				...downloadableMailMessages(unbound, [recipient]),
			},
		}),
	).toBe(0);
	await db.emailMessageSync.updateMany({
		where: { messageId, userId: recipient, source: "crm-distribution" },
		data: { mailboxAccountId: mailboxId },
	});
	await db.mailboxAccountGrant.deleteMany({
		where: { mailboxAccountId: mailboxId, recipientId: unbound },
	});
	await db.mailboxShare.deleteMany({
		where: { ownerId: recipient, recipientId: unbound },
	});
	const inbox = await request(recipient, "google.threads", false, () =>
		listMailThreads(
			scoped,
			{ folder: "inbox", mailboxAccountId: mailboxId },
			recipient,
		),
	);
	expect(inbox.threads).toHaveLength(1);
	expect(inbox.threads[0]?.latest?.direction).toBe("INBOUND");
	expect(inbox.threads[0]?.latest?.isRead).toBe(false);
	expect(inbox.threads[0]?.latest?.starred).toBe(false);
	expect(inbox.threads[0]?.latest?.pinned).toBe(false);
	const counts = await countMailFolders(
		db,
		recipient,
		mailListScope(recipient),
	);
	expect(counts.find((row) => row.kind === "INBOX")?.unread).toBe(1);
	expect(
		(await sharing.distributionOptions(actor, messageId)).members
			.filter((row) => row.id === recipient || row.id === second)
			.every((row) => row.distributed),
	).toBe(true);
	await db.user.update({
		where: { id: second },
		data: { disabledAt: new Date() },
	});
	await expect(sharing.grantMessage(actor, siblingId, input)).rejects.toThrow();
	expect(
		await db.mailDistribution.count({ where: { messageId: siblingId } }),
	).toBe(0);
});

test("unbound member receives only the explicitly distributed mail and cannot transitively share it", async () => {
	await db.accessMember.create({
		data: { userId: unbound, roleIds: [prefix] },
	});
	const concurrent = await Promise.all([
		sharing.grantMessage(
			actor,
			siblingId,
			[{ userId: unbound, mailboxId: null }],
			true,
		),
		sharing.grantMessage(
			actor,
			siblingId,
			[{ userId: unbound, mailboxId: null }],
			true,
		),
	]);
	expect(concurrent.reduce((sum, result) => sum + result.delivered, 0)).toBe(1);
	expect(
		concurrent.reduce((sum, result) => sum + result.alreadyDelivered, 0),
	).toBe(1);
	const copy = await db.emailMessageSync.findFirstOrThrow({
		where: {
			messageId: siblingId,
			userId: unbound,
			source: "crm-distribution",
		},
	});
	expect([copy.mailboxAccountId, copy.mailboxAddress]).toEqual([null, null]);
	expect(
		(
			await db.mailPersonalState.findUniqueOrThrow({
				where: { userId_messageId: { userId: unbound, messageId: siblingId } },
			})
		).isRead,
	).toBe(true);
	expect(await db.mailboxAccount.count({ where: { userId: unbound } })).toBe(0);
	await db.accessRole.update({
		where: { id: prefix },
		data: {
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "mail", action: "share", scope: "own" },
			],
		},
	});
	await expect(
		sharing.distributionOptions(unbound, siblingId),
	).rejects.toThrow();
	await expect(
		sharing.grantMessage(unbound, siblingId, [
			{ userId: recipient, mailboxId },
		]),
	).rejects.toThrow();
	expect(
		await db.emailMessage.count({
			where: { id: siblingId, ...readableMailMessages(unbound) },
		}),
	).toBe(1);
	expect(
		await db.emailMessage.count({
			where: { id: siblingId, ...downloadableMailMessages(unbound, []) },
		}),
	).toBe(1);
	const inbox = await request(unbound, "google.threads", false, () =>
		listMailThreads(scoped, { folder: "inbox" }, unbound),
	);
	expect(inbox.threads.some((row) => row.id === threadId)).toBe(true);
	const search = await request(unbound, "google.threads", false, () =>
		listMailThreads(scoped, { folder: "all", q: "Fixture message 0" }, unbound),
	);
	expect(search.threads.some((row) => row.id === threadId)).toBe(true);
	const otherSearch = await request(unbound, "google.threads", false, () =>
		listMailThreads(scoped, { folder: "all", q: "Fixture message 1" }, unbound),
	);
	expect(otherSearch.threads.some((row) => row.id === threadId)).toBe(false);
	await db.mailboxShare.create({
		data: { ownerId: unbound, recipientId: recipient },
	});
	await db.accessMailboxGrant.create({
		data: {
			ownerId: unbound,
			recipientId: recipient,
			canRead: true,
			canDownload: true,
		},
	});
	expect(
		await request(recipient, "google.threads", false, () =>
			scoped.emailMessage.count({ where: { id: siblingId } }),
		),
	).toBe(0);
	expect(
		await request(recipient, "google.threads", false, () =>
			scoped.emailMessageSync.count({
				where: { messageId: siblingId, userId: unbound },
			}),
		),
	).toBe(0);
	expect(
		await db.emailMessage.count({
			where: { id: siblingId, ...readableMailMessages(recipient) },
		}),
	).toBe(0);
	expect(
		await db.emailMessage.count({
			where: {
				id: siblingId,
				...downloadableMailMessages(recipient, [unbound]),
			},
		}),
	).toBe(0);
	await db.mailboxShare.deleteMany({
		where: { ownerId: unbound, recipientId: recipient },
	});
	await db.accessMailboxGrant.deleteMany({
		where: { ownerId: unbound, recipientId: recipient },
	});
});

test("pilot hooks atomically record created IDs and rollback every write on failure", async () => {
	const row = await db.emailMessage.create({
		data: {
			threadId,
			rfcMessageId: `${prefix}-pilot`,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "fixture@example.test",
			recipients: [],
			sentAt: new Date(),
		},
	});
	const recipients = [{ userId: unbound, mailboxId: null }];
	const hook = {
		before: async () => {},
		after: async (
			tx: Parameters<
				NonNullable<Parameters<MailSharingService["grantMessage"]>[4]>["after"]
			>[0],
			created: Parameters<
				NonNullable<Parameters<MailSharingService["grantMessage"]>[4]>["after"]
			>[1],
		) => {
			await tx.accessAudit.create({
				data: {
					actorId: actor,
					action: "test.pilot",
					targetId: created.receiptId,
					after: created,
				},
			});
			throw new Error("synthetic interruption");
		},
	};
	await expect(
		request(actor, "mailSharing.grantMessage", true, () =>
			service.grantMessage(actor, row.id, recipients, true, hook),
		),
	).rejects.toThrow("synthetic interruption");
	expect(
		await db.mailDistribution.count({ where: { messageId: row.id } }),
	).toBe(0);
	expect(
		await db.emailMessageSync.count({ where: { messageId: row.id } }),
	).toBe(0);
	expect(
		await db.mailPersonalState.count({ where: { messageId: row.id } }),
	).toBe(0);
	expect(
		await db.accessAudit.count({
			where: { targetId: row.id, action: "mail.distribute" },
		}),
	).toBe(0);
});

test("pilot validates current customer and records exact generated IDs in the same transaction", async () => {
	const company = await db.company.create({
		data: { name: `${prefix}-pilot`, ownerId: unbound, poolState: "PRIVATE" },
	});
	const pilotThread = await db.emailThread.create({
		data: {
			companyId: company.id,
			rootMessageId: `${prefix}-pilot-thread`,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	const account = await db.mailboxAccount.findFirstOrThrow({
		where: { userId: actor },
	});
	const message = await db.emailMessage.create({
		data: {
			threadId: pilotThread.id,
			rfcMessageId: `${prefix}-pilot-exact`,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "fixture@example.test",
			recipients: [],
			sentAt: new Date(),
			syncs: {
				create: {
					userId: actor,
					source: "fixture",
					mailboxAccountId: account.id,
				},
			},
		},
		include: { syncs: true },
	});
	const sourceCopy = message.syncs[0];
	if (!sourceCopy) throw new Error("Missing fixture source copy");
	const item = {
		batchId: "pilot-fixture-01",
		actorId: actor,
		recipientId: unbound,
		companyId: company.id,
		threadId: pilotThread.id,
		messageId: message.id,
		sourceCopyId: sourceCopy.id,
		sourceAccountId: account.id,
	};
	const plan = [item];
	const hash = pilotPlanHash(plan);
	expect(
		await request(actor, "mailSharing.grantMessage", true, () =>
			distributePilotItem(service, item, hash),
		),
	).toEqual({ delivered: 1, alreadyDelivered: 0 });
	const ledger = await db.accessAudit.findFirstOrThrow({
		where: { action: "mail.distribute.pilot", actorId: actor },
	});
	const saved = ledger.after as {
		receiptId: string;
		copyId: string;
		auditId: string;
		stateUpdatedAt: string;
	};
	expect(
		await db.mailDistribution.count({
			where: { id: saved.receiptId, messageId: message.id },
		}),
	).toBe(1);
	expect(
		await db.emailMessageSync.count({
			where: { id: saved.copyId, userId: unbound },
		}),
	).toBe(1);
	expect(
		await db.accessAudit.count({
			where: { id: saved.auditId, action: "mail.distribute" },
		}),
	).toBe(1);
	await expect(
		request(actor, "mailSharing.grantMessage", true, () =>
			distributePilotItem(service, item),
		),
	).rejects.toThrow();
	const resumed = await request(actor, "mailSharing.grantMessage", true, () =>
		runPilotBatch(scoped, service, plan, hash),
	);
	expect(resumed.results[0]?.status).toBe("already_recorded");
	await expect(
		runPilotBatch(scoped, service, plan, "invalid"),
	).rejects.toThrow();
	expect(
		(
			await request(actor, "mailSharing.grantMessage", true, () =>
				rollbackPilotItem(scoped, actor, item.batchId, saved.receiptId),
			)
		).status,
	).toBe("eligible");
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: unbound, messageId: message.id } },
		data: { starred: true },
	});
	expect(
		(
			await request(actor, "mailSharing.grantMessage", true, () =>
				rollbackPilotItem(scoped, actor, item.batchId, saved.receiptId, true),
			)
		).status,
	).toBe("conflict");
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: unbound, messageId: message.id } },
		data: { starred: false, updatedAt: new Date(saved.stateUpdatedAt) },
	});
	expect(
		(
			await request(actor, "mailSharing.grantMessage", true, () =>
				rollbackPilotItem(scoped, actor, item.batchId, saved.receiptId, true),
			)
		).status,
	).toBe("reverted");
	expect(
		(
			await request(actor, "mailSharing.grantMessage", true, () =>
				rollbackPilotItem(scoped, actor, item.batchId, saved.receiptId, true),
			)
		).status,
	).toBe("already_reverted");
	expect(await db.emailMessage.count({ where: { id: message.id } })).toBe(1);
	expect(
		await db.emailMessageSync.count({ where: { id: item.sourceCopyId } }),
	).toBe(1);
	await db.emailThread.delete({ where: { id: pilotThread.id } });
	await db.company.delete({ where: { id: company.id } });
});

test("multi-mail batch resumes after interruption and rolls back only unchanged entries", async () => {
	const pilotRecipient = `${prefix}-pilot-recipient`;
	users.push(pilotRecipient);
	await db.user.create({
		data: {
			id: pilotRecipient,
			name: pilotRecipient,
			email: `${pilotRecipient}@example.test`,
			emailVerified: true,
		},
	});
	await ensureWorkspaceMembership(pilotRecipient);
	const company = await db.company.create({
		data: {
			name: `${prefix}-multi`,
			ownerId: pilotRecipient,
			poolState: "PRIVATE",
		},
	});
	const account = await db.mailboxAccount.findFirstOrThrow({
		where: { userId: actor },
	});
	const items: PilotItem[] = [];
	for (let i = 0; i < 254; i++) {
		const thread = await db.emailThread.create({
			data: {
				companyId: company.id,
				rootMessageId: `${prefix}-multi-${i}`,
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
			},
		});
		const message = await db.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: `${prefix}-multi-${i}`,
				syncedByUserId: actor,
				direction: "INBOUND",
				fromEmail: "fixture@example.test",
				recipients: [],
				sentAt: new Date(),
				syncs: {
					create: {
						userId: actor,
						source: "fixture",
						mailboxAccountId: account.id,
					},
				},
			},
			include: { syncs: true },
		});
		const source = message.syncs[0];
		if (!source) throw Error("missing source copy");
		items.push({
			batchId: "pilot-fixture-multi",
			actorId: actor,
			recipientId: pilotRecipient,
			sourceAccountId: account.id,
			companyId: company.id,
			threadId: thread.id,
			messageId: message.id,
			sourceCopyId: source.id,
		});
	}
	const hash = pilotPlanHash(items);
	const preview = JSON.stringify({
		identities: [{ id: pilotRecipient }],
		sourceMailbox: { id: account.id, userId: actor },
		eligibleCount: items.length,
		eligible: items.map((item) => ({
			companyId: item.companyId,
			threadId: item.threadId,
			messageId: item.messageId,
			sourceCopyIds: [item.sourceCopyId],
			reasons: [],
		})),
	});
	const previewHash = createHash("sha256").update(preview).digest("hex");
	const expected = {
		batchId: "pilot-fixture-multi",
		actorId: actor,
		recipientId: pilotRecipient,
		sourceAccountId: account.id,
	};
	expect(pilotItemsFromPreview(preview, previewHash, expected)).toEqual(items);
	expect(() =>
		pilotItemsFromPreview(`${preview} `, previewHash, expected),
	).toThrow();
	await db.company.update({
		where: { id: company.id },
		data: { ownerId: actor },
	});
	const staleOwner = await request(
		actor,
		"mailSharing.grantMessage",
		true,
		() => runPilotBatch(scoped, service, items, hash, 1),
	);
	expect(staleOwner.results[0]?.status).toBe("failed_recheck");
	await db.company.update({
		where: { id: company.id },
		data: { ownerId: pilotRecipient },
	});
	const firstItem = items[0];
	if (!firstItem) throw Error("missing first fixture");
	await db.emailMessageSync.update({
		where: { id: firstItem.sourceCopyId },
		data: { providerDeletedAt: new Date() },
	});
	const missingSource = await request(
		actor,
		"mailSharing.grantMessage",
		true,
		() => runPilotBatch(scoped, service, items, hash, 1),
	);
	expect(missingSource.results[0]?.status).toBe("failed_recheck");
	await db.emailMessageSync.update({
		where: { id: firstItem.sourceCopyId },
		data: { providerDeletedAt: null },
	});
	const preflightDir = mkdtempSync(join(tmpdir(), "pilot-preflight-"));
	const preflightFile = join(preflightDir, "plan.json");
	writeFileSync(preflightFile, JSON.stringify({ items, planHash: hash }));
	const checkPreflight = () => {
		const check = Bun.spawnSync(
			[
				process.execPath,
				join(import.meta.dir, "fixtures", "pilot-batch-rehearsal.mjs"),
				"check",
				preflightFile,
			],
			{ env: process.env, stdout: "pipe", stderr: "pipe" },
		);
		if (check.exitCode !== 0) throw Error(check.stderr.toString());
		return JSON.parse(check.stdout.toString()) as {
			checked: number;
			invalid: number;
			alreadyRecorded: number;
		};
	};
	expect(checkPreflight()).toEqual({
		checked: 254,
		invalid: 0,
		alreadyRecorded: 0,
	});
	const first = await request(actor, "mailSharing.grantMessage", true, () =>
		runPilotBatch(scoped, service, items, hash, 1),
	);
	expect(checkPreflight()).toEqual({
		checked: 254,
		invalid: 0,
		alreadyRecorded: 1,
	});
	expect(first.results.map((r) => r.status)).toEqual(["created"]);
	const organization = await db.organization.findUniqueOrThrow({
		where: { id: WORKSPACE_ID },
	});
	writeFileSync(
		preflightFile,
		JSON.stringify({
			items,
			planHash: hash,
			preview,
			previewHash,
			slug: organization.slug,
			mailboxEmail: account.email,
		}),
	);
	const entry = Bun.spawnSync(
		[
			process.execPath,
			join(import.meta.dir, "fixtures", "pilot-batch-rehearsal.mjs"),
			"resume",
			preflightFile,
		],
		{ env: process.env, stdout: "pipe", stderr: "pipe" },
	);
	if (entry.exitCode !== 0) throw Error(entry.stderr.toString());
	const entryResult = JSON.parse(entry.stdout.toString()) as {
		counts: { already_recorded: number; created: number };
		total: number;
		isolated: boolean;
		interruptedAt: number;
		interruptedExit: number;
	};
	expect(entryResult.isolated).toBe(true);
	expect(entryResult.total).toBe(254);
	expect(entryResult.interruptedExit).not.toBe(0);
	expect(entryResult.interruptedAt).toBeGreaterThanOrEqual(5);
	expect(entryResult.counts.already_recorded).toBe(entryResult.interruptedAt);
	expect(entryResult.counts.created).toBe(254 - entryResult.interruptedAt);
	const resumed = await request(actor, "mailSharing.grantMessage", true, () =>
		runPilotBatch(scoped, service, items, hash),
	);
	expect(checkPreflight()).toEqual({
		checked: 254,
		invalid: 0,
		alreadyRecorded: 254,
	});
	rmSync(preflightDir, { recursive: true, force: true });
	expect(
		resumed.results.filter((r) => r.status === "already_recorded"),
	).toHaveLength(254);
	expect(resumed.results.filter((r) => r.status === "created")).toHaveLength(0);
	const records = await db.accessAudit.findMany({
		where: { action: "mail.distribute.pilot", actorId: actor },
		orderBy: { createdAt: "asc" },
	});
	const entries = records.filter(
		(r) => (r.after as { batchId?: string })?.batchId === "pilot-fixture-multi",
	);
	expect(entries).toHaveLength(254);
	const directory = mkdtempSync(join(tmpdir(), "mail-pilot-test-"));
	try {
		const manifestFile = join(directory, "plan.json");
		writeFileSync(manifestFile, JSON.stringify({ items, planHash: hash }));
		const env = {
			...process.env,
			MAIL_SENDING_ENABLED: "false",
			MAIL_SEND_QUEUE_ENABLED: "false",
			MAIL_AUTO_SYNC_ENABLED: "false",
			AGENT_BACKGROUND_TASKS_ENABLED: "false",
		};
		const cli = Bun.spawnSync(
			[
				process.execPath,
				"scripts/pilot-distribution-rehearsal.ts",
				"run",
				manifestFile,
			],
			{ cwd: join(import.meta.dir, ".."), env, stdout: "pipe", stderr: "pipe" },
		);
		expect(cli.exitCode).toBe(0);
		const report = JSON.parse(cli.stdout.toString()) as {
			results: Array<{ status: string }>;
		};
		expect(
			report.results.filter((result) => result.status === "already_recorded"),
		).toHaveLength(254);
		const previewCli = Bun.spawnSync(
			[
				process.execPath,
				"scripts/pilot-distribution-rehearsal.ts",
				"rollback-preview",
				manifestFile,
			],
			{ cwd: join(import.meta.dir, ".."), env, stdout: "pipe", stderr: "pipe" },
		);
		expect(previewCli.exitCode).toBe(0);
		const previewReport = JSON.parse(previewCli.stdout.toString()) as {
			dryRun: boolean;
			results: Array<{ status: string }>;
		};
		expect(previewReport.dryRun).toBe(true);
		expect(
			previewReport.results.filter((result) => result.status === "eligible"),
		).toHaveLength(254);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
	await db.mailPersonalState.update({
		where: {
			userId_messageId: {
				userId: pilotRecipient,
				messageId: items[1]?.messageId ?? "",
			},
		},
		data: { starred: true },
	});
	const dry = await request(actor, "mailSharing.grantMessage", true, () =>
		rollbackPilotBatch(scoped, actor, "pilot-fixture-multi"),
	);
	expect(dry.dryRun).toBe(true);
	expect(
		dry.results.filter((result) => result.status === "eligible"),
	).toHaveLength(253);
	expect(
		await db.mailDistribution.count({
			where: { messageId: { in: items.map((i) => i.messageId) } },
		}),
	).toBe(254);
	const rollback = await request(actor, "mailSharing.grantMessage", true, () =>
		rollbackPilotBatch(scoped, actor, "pilot-fixture-multi", true),
	);
	const statuses = rollback.results.map((result) => result.status);
	expect(statuses.filter((status) => status === "reverted")).toHaveLength(253);
	expect(statuses.filter((status) => status === "conflict")).toHaveLength(1);
	const repeatedRollback = await request(
		actor,
		"mailSharing.grantMessage",
		true,
		() => rollbackPilotBatch(scoped, actor, "pilot-fixture-multi", true),
	);
	expect(
		repeatedRollback.results.filter(
			(result) => result.status === "already_reverted",
		),
	).toHaveLength(253);
	expect(
		repeatedRollback.results.filter((result) => result.status === "conflict"),
	).toHaveLength(1);
	const afterRollback = await request(
		actor,
		"mailSharing.grantMessage",
		true,
		() => runPilotBatch(scoped, service, items, hash),
	);
	expect(
		afterRollback.results.filter(
			(result) => result.status === "already_reverted",
		),
	).toHaveLength(253);
	expect(
		await db.emailMessage.count({
			where: { id: { in: items.map((i) => i.messageId) } },
		}),
	).toBe(254);
	expect(
		await db.emailMessageSync.count({
			where: { id: { in: items.map((i) => i.sourceCopyId) } },
		}),
	).toBe(254);
	await db.emailThread.deleteMany({
		where: { id: { in: items.map((i) => i.threadId) } },
	});
	await db.company.delete({ where: { id: company.id } });
}, 120000);

test("pending times persist, reject stale edits and other owners, and clear without changing follow-up dates", async () => {
	const work = new MailWorkService(db);
	const at = new Date(Date.now() + 86400000).toISOString();
	await work.change(
		{
			threadId,
			status: "WAITING",
			expectedVersion: null,
			snoozedUntil: at,
			followUpAt: at,
		},
		actor,
	);
	const saved = await work.detail(threadId, actor);
	if (!saved.work) throw Error("Missing saved work");
	expect(saved.work?.snoozedUntil).toBe(at);
	expect(
		(await work.list({ view: "snoozed", team: false, focus: "all" }, actor))
			.rows,
	).toHaveLength(1);
	await expect(
		work.change(
			{
				threadId,
				status: "WAITING",
				expectedVersion: null,
				snoozedUntil: null,
			},
			actor,
		),
	).rejects.toThrow();
	await expect(
		work.change(
			{
				threadId,
				status: "WAITING",
				expectedVersion: saved.work.version,
				snoozedUntil: null,
			},
			recipient,
		),
	).rejects.toThrow();
	await work.change(
		{
			threadId,
			status: "WAITING",
			expectedVersion: saved.work.version,
			snoozedUntil: null,
		},
		actor,
	);
	const cleared = await work.detail(threadId, actor);
	expect(cleared.work?.snoozedUntil).toBeNull();
	expect(cleared.work?.followUpAt).toBe(at);
});
