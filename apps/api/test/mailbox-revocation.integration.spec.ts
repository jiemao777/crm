import { afterAll, beforeAll, describe, expect, it, mock } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { RESOURCE_ACTIONS } from "@crm/db/access-policy";
import { readMailHistory } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ConversationService } from "../src/google/conversation.service";
import { EmailDraftService } from "../src/google/email-draft.service";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const dedicated = true;
const run = `mailbox-revocation-${randomUUID()}`;
const ownerId = `${run}-owner`;
const recipientId = `${run}-recipient`;
const peerId = `${run}-peer`;
const roleId = `${run}-role`;
const users = [ownerId, recipientId, peerId];
const threadIds: string[] = [];
const where = { ownerId, recipientId };
const allowed = { canRead: true, canSend: true, canDownload: true };
const revoked = { canRead: false, canSend: false, canDownload: false };
const access = new AccessService(db);
const sharing = new MailSharingService(db);
const guarded = accessDatabase(db);
const guardedAccess = new AccessService(guarded);
const guardedSharing = new MailSharingService(guarded);
const conversations = new ConversationService(
	guarded,
	{} as never,
	{} as never,
);
const smtp = mock(async () => {
	throw new Error("Unexpected fixture SMTP invocation");
});
const drafts = new EmailDraftService(
	guarded,
	{ send: smtp } as never,
	conversations,
);
let previousEnabled: boolean | undefined;
let organizationCreated = false;

beforeAll(async () => {
	if (!dedicated) return;
	organizationCreated = !(await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	}));
	const previous = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	previousEnabled = previous?.enabled;
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, name: run, slug: run, createdAt: new Date() },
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
				role: userId === ownerId ? "owner" : "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
	}
	await db.zohoMailbox.create({
		data: {
			userId: ownerId,
			email: `${ownerId}@example.test`,
			encryptedPassword: "synthetic-not-a-credential",
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
}, 30000);

afterAll(async () => {
	if (!dedicated) return;
	await db.agentTask.deleteMany({ where: { userId: { in: users } } });
	await db.emailThread.deleteMany({ where: { id: { in: threadIds } } });
	await db.accessMailboxGrant.deleteMany({ where: { ownerId } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (previousEnabled === undefined)
		await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	else
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: previousEnabled },
		});
	if (organizationCreated)
		await db.organization.deleteMany({
			where: { id: WORKSPACE_ID, slug: run },
		});
	await db.$disconnect();
}, 30000);

async function grantFixture() {
	const grant = await db.accessMailboxGrant.findUnique({
		where: { ownerId_recipientId: where },
	});
	await access.saveMailbox(ownerId, {
		...where,
		...allowed,
		version: grant?.version ?? 0,
	});
	const id = `${run}-${randomUUID()}`;
	const thread = await db.emailThread.create({
		data: {
			id,
			rootMessageId: id,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
			messageCount: 1,
			messages: {
				create: {
					rfcMessageId: `${id}@example.test`,
					direction: "INBOUND",
					fromEmail: "fixture@example.test",
					recipients: [{ kind: "to", email: `${ownerId}@example.test` }],
					subject: "Revocation fixture",
					body: "Synthetic fixture mail",
					sentAt: new Date(),
					syncedByUserId: ownerId,
					syncs: { create: { userId: ownerId, source: "fixture" } },
					attachments: {
						create: {
							filename: "fixture.txt",
							mimeType: "text/plain",
							size: 3,
							content: new Uint8Array([1, 2, 3]),
						},
					},
				},
			},
		},
		include: { messages: { include: { attachments: true } } },
	});
	threadIds.push(thread.id);
	const draft = await drafts.save(
		{
			to: [{ email: "fixture@example.test" }],
			cc: [],
			bcc: [],
			subject: "Fixture",
			body: "Fixture",
		},
		recipientId,
	);
	const selected = await access.chooseSender(recipientId, {
		draftId: draft.id,
		ownerId,
		contentVersion: draft.contentVersion,
	});
	const attachment = thread.messages[0]?.attachments[0];
	if (!attachment) throw new Error("Fixture attachment was not created");
	return { thread, draft: selected, attachmentId: attachment.id };
}

async function pendingTasks() {
	const dueAt = new Date();
	const [pending, completed, peer, actor] = await Promise.all([
		db.agentTask.create({
			data: { userId: recipientId, kind: "mail-assist", reason: run, dueAt },
		}),
		db.agentTask.create({
			data: {
				userId: recipientId,
				kind: "mail-assist",
				reason: run,
				dueAt,
				finishedAt: dueAt,
				outcome: "Fixture completed",
			},
		}),
		db.agentTask.create({
			data: { userId: peerId, kind: "mail-assist", reason: run, dueAt },
		}),
		db.agentTask.create({
			data: { userId: ownerId, kind: "mail-assist", reason: run, dueAt },
		}),
	]);
	return { pending, completed, peer, actor };
}

async function lifecycleSnapshot() {
	const [policy, audit] = await Promise.all([
		db.accessPolicy.findUniqueOrThrow({ where: { id: WORKSPACE_ID } }),
		db.accessAudit.findMany({
			where: { actorId: ownerId, targetId: `${ownerId}:${recipientId}` },
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
		}),
	]);
	return { version: policy.version, audit };
}

async function assertRevoked(
	fixture: Awaited<ReturnType<typeof grantFixture>>,
) {
	for (const action of ["read", "download", "send"] as const)
		await expect(
			access.assertMailbox(recipientId, ownerId, action),
		).rejects.toBeInstanceOf(ForbiddenException);
	const context = await access.requestContext(
		recipientId,
		"google.thread",
		false,
	);
	if (!context) throw new Error("Fixture permission policy is not enabled");
	await expect(
		withAccess(context, () =>
			conversations.thread(fixture.thread.id, recipientId),
		),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		conversations.attachmentContent(fixture.attachmentId, recipientId),
	).rejects.toBeInstanceOf(NotFoundException);
	expect(
		await readMailHistory(db, { id: fixture.thread.id }, recipientId),
	).toHaveLength(0);
	await expect(
		drafts.send(fixture.draft.id, recipientId, fixture.draft.contentVersion),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect(smtp).not.toHaveBeenCalled();
	expect(
		(await db.emailDraft.findUniqueOrThrow({ where: { id: fixture.draft.id } }))
			.status,
	).toBe("DRAFT");
	expect(
		await db.emailSendAttempt.count({ where: { draftId: fixture.draft.id } }),
	).toBe(0);
}

describe.skipIf(!dedicated)("mailbox revocation lifecycle", () => {
	it.each(["legacy", "fine"] as const)(
		"revokes %s access and records one atomic permission change",
		async (entrypoint) => {
			const fixture = await grantFixture();
			const context = await access.requestContext(
				recipientId,
				"google.thread",
				false,
			);
			if (!context) throw new Error("Fixture permission policy is not enabled");
			expect(
				(
					await withAccess(context, () =>
						conversations.thread(fixture.thread.id, recipientId),
					)
				).messages,
			).toHaveLength(1);
			expect(
				(
					await conversations.attachmentContent(
						fixture.attachmentId,
						recipientId,
					)
				).content,
			).not.toBeNull();
			const tasks = await pendingTasks();
			const before = await lifecycleSnapshot();
			const grant = await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			});
			const caller = await guardedAccess.requestContext(
				ownerId,
				entrypoint === "legacy" ? "mailSharing.revoke" : "access.saveMailbox",
				true,
			);
			if (!caller) throw new Error("Fixture permission policy is not enabled");
			await withAccess(caller, async () => {
				if (entrypoint === "legacy")
					await guardedSharing.revoke(ownerId, recipientId);
				else
					await guardedAccess.saveMailbox(ownerId, {
						...where,
						...revoked,
						version: grant.version,
					});
				expect(currentAccess()).toBe(caller);
				expect(caller.scopes.AgentTask).toEqual({ userId: ownerId });
				expect(caller.writeScopes?.AgentTask).toBeUndefined();
				expect(
					await guarded.agentTask.findUnique({
						where: { id: tasks.pending.id },
					}),
				).toBeNull();
			});
			await assertRevoked(fixture);
			expect(
				await db.mailboxShare.findUnique({
					where: { ownerId_recipientId: where },
				}),
			).toBeNull();
			expect(
				await db.accessMailboxGrant.findUniqueOrThrow({
					where: { ownerId_recipientId: where },
				}),
			).toMatchObject({ ...revoked, version: grant.version + 1 });
			const after = await lifecycleSnapshot();
			expect(after.version).toBe(before.version + 1);
			expect(after.audit).toHaveLength(before.audit.length + 1);
			const audit = after.audit.find(
				(entry) => !before.audit.some((previous) => previous.id === entry.id),
			);
			expect(audit?.action).toBe(
				entrypoint === "legacy" ? "mailbox.revoke" : "mailbox.grant",
			);
			expect(audit?.before).toEqual(allowed);
			expect(audit?.after).toEqual(revoked);
			const pending = await db.agentTask.findUniqueOrThrow({
				where: { id: tasks.pending.id },
			});
			expect(pending.finishedAt).not.toBeNull();
			expect(pending.outcome).toBe("Cancelled: mailbox permissions changed.");
			expect(
				await db.agentTask.findUniqueOrThrow({
					where: { id: tasks.completed.id },
				}),
			).toEqual(tasks.completed);
			expect(
				await db.agentTask.findUniqueOrThrow({ where: { id: tasks.peer.id } }),
			).toEqual(tasks.peer);
			expect(
				await db.agentTask.findUniqueOrThrow({ where: { id: tasks.actor.id } }),
			).toEqual(tasks.actor);
		},
		15000,
	);

	it("revokes a fine grant even when its legacy share is absent", async () => {
		const fixture = await grantFixture();
		const grant = await db.accessMailboxGrant.findUniqueOrThrow({
			where: { ownerId_recipientId: where },
		});
		await db.mailboxShare.delete({ where: { ownerId_recipientId: where } });
		const tasks = await pendingTasks();
		const before = await lifecycleSnapshot();
		await sharing.revoke(ownerId, recipientId);
		await assertRevoked(fixture);
		expect(
			await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			}),
		).toMatchObject({ ...revoked, version: grant.version + 1 });
		expect((await lifecycleSnapshot()).version).toBe(before.version + 1);
		expect(
			(
				await db.agentTask.findUniqueOrThrow({
					where: { id: tasks.pending.id },
				})
			).finishedAt,
		).not.toBeNull();
	}, 15000);

	it("returns 404 without cancelling tasks, incrementing policy or writing audit when no grant exists", async () => {
		await db.mailboxShare.deleteMany({ where });
		await db.accessMailboxGrant.deleteMany({ where });
		const tasks = await pendingTasks();
		const before = await lifecycleSnapshot();
		await expect(sharing.revoke(ownerId, recipientId)).rejects.toBeInstanceOf(
			NotFoundException,
		);
		expect(await lifecycleSnapshot()).toEqual(before);
		expect(
			await db.agentTask.findUniqueOrThrow({ where: { id: tasks.pending.id } }),
		).toEqual(tasks.pending);
	});

	it("revokes a legacy-only share and records its previous read and download permissions", async () => {
		await db.accessMailboxGrant.deleteMany({ where });
		await db.mailboxShare.upsert({
			where: { ownerId_recipientId: where },
			create: where,
			update: {},
		});
		const tasks = await pendingTasks();
		const before = await lifecycleSnapshot();
		await sharing.revoke(ownerId, recipientId);
		expect(
			await db.mailboxShare.findUnique({
				where: { ownerId_recipientId: where },
			}),
		).toBeNull();
		const after = await lifecycleSnapshot();
		expect(after.version).toBe(before.version + 1);
		expect(after.audit).toHaveLength(before.audit.length + 1);
		const audit = after.audit.find(
			(entry) => !before.audit.some((previous) => previous.id === entry.id),
		);
		expect(audit?.before).toEqual({
			canRead: true,
			canSend: false,
			canDownload: true,
		});
		expect(audit?.after).toEqual(revoked);
		expect(
			await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			}),
		).toMatchObject({ ...revoked, version: 1 });
		expect(
			(
				await db.agentTask.findUniqueOrThrow({
					where: { id: tasks.pending.id },
				})
			).finishedAt,
		).not.toBeNull();
	});

	it("serializes concurrent legacy revocations into one change and one 404", async () => {
		const fixture = await grantFixture();
		const before = await lifecycleSnapshot();
		const results = await Promise.allSettled([
			sharing.revoke(ownerId, recipientId),
			sharing.revoke(ownerId, recipientId),
		]);
		expect(
			results.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		const failures = results.filter((result) => result.status === "rejected");
		expect(failures).toHaveLength(1);
		expect(failures[0]?.reason).toBeInstanceOf(NotFoundException);
		const after = await lifecycleSnapshot();
		expect(after.version).toBe(before.version + 1);
		expect(after.audit).toHaveLength(before.audit.length + 1);
		await assertRevoked(fixture);
	}, 15000);

	it("rejects a stale fine update without lifecycle side effects", async () => {
		const fixture = await grantFixture();
		const grant = await db.accessMailboxGrant.findUniqueOrThrow({
			where: { ownerId_recipientId: where },
		});
		const tasks = await pendingTasks();
		const before = await lifecycleSnapshot();
		await expect(
			access.saveMailbox(ownerId, {
				...where,
				...revoked,
				version: grant.version + 1,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await lifecycleSnapshot()).toEqual(before);
		expect(
			await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			}),
		).toEqual(grant);
		expect(
			await db.agentTask.findUniqueOrThrow({ where: { id: tasks.pending.id } }),
		).toEqual(tasks.pending);
		await access.assertMailbox(recipientId, ownerId, "read");
		expect(
			(await conversations.thread(fixture.thread.id, recipientId)).messages,
		).toHaveLength(1);
	}, 15000);

	it("keeps an inactive grant tombstone and returns 404 without lifecycle side effects", async () => {
		await grantFixture();
		await sharing.revoke(ownerId, recipientId);
		const tombstone = await db.accessMailboxGrant.findUniqueOrThrow({
			where: { ownerId_recipientId: where },
		});
		const tasks = await pendingTasks();
		const before = await lifecycleSnapshot();
		await expect(sharing.revoke(ownerId, recipientId)).rejects.toBeInstanceOf(
			NotFoundException,
		);
		expect(await lifecycleSnapshot()).toEqual(before);
		expect(
			await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			}),
		).toEqual(tombstone);
		expect(
			await db.agentTask.findUniqueOrThrow({ where: { id: tasks.pending.id } }),
		).toEqual(tasks.pending);
	}, 15000);

	it("does not reuse an old grant version after legacy revocation and regranting", async () => {
		await db.accessMailboxGrant.deleteMany({ where });
		const original = await db.accessMailboxGrant.create({
			data: { ...where, ...allowed, version: 0 },
		});
		await db.mailboxShare.upsert({
			where: { ownerId_recipientId: where },
			create: where,
			update: {},
		});
		await sharing.revoke(ownerId, recipientId);
		const tombstone = await db.accessMailboxGrant.findUniqueOrThrow({
			where: { ownerId_recipientId: where },
		});
		expect(tombstone).toMatchObject({
			id: original.id,
			...revoked,
			version: 1,
		});
		const beforeStale = await lifecycleSnapshot();
		await expect(
			access.saveMailbox(ownerId, {
				...where,
				...allowed,
				version: original.version,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await lifecycleSnapshot()).toEqual(beforeStale);
		await sharing.grant(ownerId, recipientId);
		const regranted = await db.accessMailboxGrant.findUniqueOrThrow({
			where: { ownerId_recipientId: where },
		});
		expect(regranted).toMatchObject({
			id: original.id,
			canRead: true,
			canSend: false,
			canDownload: true,
			version: 2,
		});
		const beforeResaved = await lifecycleSnapshot();
		for (const version of [original.version, tombstone.version])
			await expect(
				access.saveMailbox(ownerId, { ...where, ...allowed, version }),
			).rejects.toBeInstanceOf(ConflictException);
		expect(await lifecycleSnapshot()).toEqual(beforeResaved);
	}, 15000);

	it("starts a new legacy grant at version one and rejects a version-zero settings form", async () => {
		await db.mailboxShare.deleteMany({ where });
		await db.accessMailboxGrant.deleteMany({ where });
		await sharing.grant(ownerId, recipientId);
		expect(
			await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			}),
		).toMatchObject({
			canRead: true,
			canSend: false,
			canDownload: true,
			version: 1,
		});
		const before = await lifecycleSnapshot();
		await expect(
			access.saveMailbox(ownerId, { ...where, ...allowed, version: 0 }),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await lifecycleSnapshot()).toEqual(before);
	});

	it("records legacy-only read and download access when the fine entrypoint revokes it", async () => {
		await db.accessMailboxGrant.deleteMany({ where });
		await db.mailboxShare.upsert({
			where: { ownerId_recipientId: where },
			create: where,
			update: {},
		});
		const tasks = await pendingTasks();
		const before = await lifecycleSnapshot();
		const caller = await guardedAccess.requestContext(
			ownerId,
			"access.saveMailbox",
			true,
		);
		if (!caller) throw new Error("Fixture permission policy is not enabled");
		await withAccess(caller, () =>
			guardedAccess.saveMailbox(ownerId, { ...where, ...revoked, version: 0 }),
		);
		const after = await lifecycleSnapshot();
		expect(after.version).toBe(before.version + 1);
		expect(after.audit).toHaveLength(before.audit.length + 1);
		const audit = after.audit.find(
			(entry) => !before.audit.some((previous) => previous.id === entry.id),
		);
		expect(audit?.action).toBe("mailbox.grant");
		expect(audit?.before).toEqual({
			canRead: true,
			canSend: false,
			canDownload: true,
		});
		expect(audit?.after).toEqual(revoked);
		expect(
			await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			}),
		).toMatchObject({ ...revoked, version: 1 });
		expect(
			(
				await db.agentTask.findUniqueOrThrow({
					where: { id: tasks.pending.id },
				})
			).finishedAt,
		).not.toBeNull();
	}, 15000);

	it.each([false, true])(
		"preserves existing canSend=%s when granting legacy sharing and audits the transition",
		async (canSend) => {
			const grant = await db.accessMailboxGrant.findUnique({
				where: { ownerId_recipientId: where },
			});
			const beforePermissions = { canRead: false, canSend, canDownload: false };
			await access.saveMailbox(ownerId, {
				...where,
				...beforePermissions,
				version: grant?.version ?? 0,
			});
			const before = await lifecycleSnapshot();
			await sharing.grant(ownerId, recipientId);
			const after = await lifecycleSnapshot();
			const current = await db.accessMailboxGrant.findUniqueOrThrow({
				where: { ownerId_recipientId: where },
			});
			expect(current.canSend).toBe(canSend);
			expect(current.canRead).toBe(true);
			expect(current.canDownload).toBe(true);
			expect(after.version).toBe(before.version + 1);
			expect(after.audit).toHaveLength(before.audit.length + 1);
			const audit = after.audit.find(
				(entry) => !before.audit.some((previous) => previous.id === entry.id),
			);
			expect(audit?.action).toBe("mailbox.share");
			expect(audit?.before).toEqual(beforePermissions);
			expect(audit?.after).toEqual({ ...allowed, canSend });
		},
	);

	it("creates a missing policy disabled and serializes initial mailbox changes", async () => {
		await db.accessPolicy.delete({ where: { id: WORKSPACE_ID } });
		const roles = await db.accessRole.count();
		const initialChanges = await Promise.allSettled([
			sharing.grant(ownerId, recipientId),
			sharing.grant(ownerId, peerId),
		]);
		for (const change of initialChanges)
			if (change.status === "rejected") throw change.reason;
		expect(
			await db.accessPolicy.findUniqueOrThrow({ where: { id: WORKSPACE_ID } }),
		).toMatchObject({ enabled: false, version: 2 });
		expect(await db.accessRole.count()).toBe(roles);
	}, 15000);
});
