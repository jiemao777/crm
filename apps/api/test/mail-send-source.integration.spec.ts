import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import { RESOURCE_ACTIONS } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import { contentVersion } from "../src/google/email-draft.service";
import { assertMailDraftAttachmentSources } from "../src/google/mail-draft-attachment-access";
import { MailDelivery } from "../src/mail/mail-delivery";
import { MailOrganizationService } from "../src/mail-organization/mail-organization.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const isolated = true;
const suite = describe;
const namespace = `send-source-${randomUUID()}`;
const ownerId = `${namespace}-owner`;
const actorId = `${namespace}-actor`;
const users = [ownerId, actorId];
const roleId = `${namespace}-role`;
const accountId = `${namespace}-shared-account`;
const ownAccountId = `${namespace}-disabled-own`;
const sourceId = `${namespace}-source`;
const sourceThreadId = `${namespace}-source-thread`;
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const archivedSnapshots: Record<string, unknown>[] = [];
let onArchive: (() => Promise<void>) | undefined;
const delivery = new MailDelivery(guarded, {
	async recordOutbound(input) {
		archivedSnapshots.push(input);
		await onArchive?.();
		return { id: randomUUID(), threadId: sourceThreadId };
	},
});
let priorPolicy: { enabled: boolean; version: number } | null;

async function actor<T>(
	path: string,
	operation: () => Promise<T>,
	mutation = false,
) {
	const context = await access.requestContext(actorId, path, mutation);
	if (!context)
		throw new Error("The source fixture requires real access scopes.");
	return withAccess(context, operation);
}
async function grant(canRead: boolean, canDownload: boolean) {
	await db.mailboxAccountGrant.update({
		where: {
			mailboxAccountId_recipientId: {
				mailboxAccountId: accountId,
				recipientId: actorId,
			},
		},
		data: { canRead, canDownload, canSend: true, version: { increment: 1 } },
	});
}
async function submission(
	outcome: "UNKNOWN" | "PARTIAL" | "ACCEPTED",
	withSource = true,
) {
	await grant(true, true);
	const draft = await db.emailDraft.create({
		data: {
			userId: actorId,
			senderOwnerId: withSource ? ownerId : null,
			senderAccountId: withSource ? accountId : ownAccountId,
			status: "SENDING",
			composeMode: withSource ? "FORWARD" : "NEW",
			originMessageId: withSource ? sourceId : null,
			to: [{ email: "rejected@example.test", name: null }],
			cc: [],
			bcc: [],
			subject: "Restricted subject",
			body: withSource
				? "Confidential forwarded source"
				: "Own historical content",
			attachments: {
				create: [
					{
						filename: "original.pdf",
						size: 3,
						content: new Uint8Array([1, 2, 3]),
						sourceMessageId: withSource ? sourceId : null,
					},
				],
			},
		},
		include: { attachments: true },
	});
	const snapshot = {
		senderOwnerId: draft.senderOwnerId,
		senderAccountId: draft.senderAccountId,
		senderAliasId: null,
		actualFrom: "owner@example.test",
		fromName: null,
		trackingRequested: false,
		to: [{ email: "rejected@example.test", name: null }],
		cc: [],
		bcc: [],
		subject: draft.subject,
		body: draft.body,
		bodyHtml: null,
		composeMode: draft.composeMode,
		originMessageId: draft.originMessageId,
		threadId: null,
		inReplyTo: null,
		references: null,
		contentVersion: contentVersion(draft),
	};
	const attempt = await db.emailSendAttempt.create({
		data: {
			id: randomUUID(),
			userId: actorId,
			draftId: draft.id,
			messageId: `${namespace}-${randomUUID()}@crm.example.test`,
			fromEmail: "owner@example.test",
			senderAccountId: draft.senderAccountId,
			outcome,
			snapshot,
			startedAt: new Date(Date.now() - 20 * 60_000),
			accepted: outcome === "PARTIAL" ? ["accepted@example.test"] : [],
			rejected: outcome === "PARTIAL" ? ["rejected@example.test"] : [],
			...(outcome === "ACCEPTED"
				? { archivedAt: new Date(), archivedThreadId: sourceThreadId }
				: {}),
			attachments: {
				create: draft.attachments.map((file) => ({
					filename: file.filename,
					mimeType: file.mimeType,
					size: file.size,
					content: file.content,
					contentId: file.contentId,
					sourceMessageId: file.sourceMessageId,
				})),
			},
		},
		include: { attachments: true },
	});
	await db.emailDraft.update({
		where: { id: draft.id },
		data: { currentAttemptId: attempt.id, sentMessageId: attempt.messageId },
	});
	return attempt;
}

beforeAll(async () => {
	if (!isolated) return;
	priorPolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: "Dedicated source fixture",
			slug: "ingcho",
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
	await db.mailboxAccount.create({
		data: {
			id: accountId,
			userId: ownerId,
			provider: "IMAP",
			email: "owner@example.test",
			smtpHost: "smtp.example.test",
			encryptedPassword: "synthetic-not-a-provider-credential",
			legacyDefault: false,
		},
	});
	await db.mailboxAccount.create({
		data: {
			id: ownAccountId,
			userId: actorId,
			provider: "IMAP",
			email: "own@example.test",
			enabled: false,
		},
	});
	await db.mailboxAccountGrant.create({
		data: {
			mailboxAccountId: accountId,
			recipientId: actorId,
			canRead: true,
			canSend: true,
			canDownload: true,
		},
	});
	await db.emailThread.create({
		data: {
			id: sourceThreadId,
			rootMessageId: `${namespace}@example.test`,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	await db.emailMessage.create({
		data: {
			id: sourceId,
			threadId: sourceThreadId,
			syncedByUserId: ownerId,
			rfcMessageId: `${namespace}@example.test`,
			direction: "INBOUND",
			fromEmail: "customer@example.test",
			subject: "Source subject",
			body: "Confidential source",
			snippet: "Confidential source",
			recipients: [{ email: "owner@example.test", name: null, kind: "to" }],
			sentAt: new Date(),
			syncs: {
				create: {
					userId: ownerId,
					source: `zoho:${accountId}`,
					mailboxAccountId: accountId,
					mailboxAddress: "owner@example.test",
					providerMessageId: "synthetic-original",
				},
			},
			attachments: {
				create: {
					filename: "original.pdf",
					size: 3,
					content: new Uint8Array([1, 2, 3]),
				},
			},
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
});
afterAll(async () => {
	if (!isolated) return;
	await db.emailDraft.deleteMany({ where: { userId: { in: users } } });
	await db.emailSendAttempt.deleteMany({ where: { userId: { in: users } } });
	await db.activity.deleteMany({ where: { createdById: { in: users } } });
	await db.emailThread.deleteMany({
		where: { rootMessageId: { startsWith: namespace } },
	});
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (priorPolicy)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: priorPolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
});

suite("submission snapshots retain source permissions", () => {
	test("accepted history and unknown recovery redact content after source read is revoked", async () => {
		const accepted = await submission("ACCEPTED"),
			unknown = await submission("UNKNOWN");
		expect(
			(
				await actor("google.sendAttempt", () =>
					delivery.detail(accepted.id, actorId),
				)
			).body,
		).toBe("Confidential forwarded source");
		await grant(false, false);
		const pending = await actor("google.sendAttempts", () =>
			delivery.list(actorId),
		);
		const hidden = pending.find((row) => row.id === unknown.id);
		expect(hidden).toMatchObject({
			id: unknown.id,
			outcome: "UNKNOWN",
			contentHidden: true,
			subject: "",
			to: [],
			accepted: [],
			rejected: [],
			canReview: true,
		});
		const history = await actor("google.sendHistory", () =>
			delivery.history(actorId),
		);
		expect(
			history.items.find((row) => row.id === accepted.id)?.contentHidden,
		).toBe(true);
		await expect(
			actor("google.sendAttempt", () => delivery.detail(accepted.id, actorId)),
		).rejects.toThrow();
		await expect(
			actor("google.sendAttempt", () => delivery.detail(unknown.id, actorId)),
		).rejects.toThrow();
		const review = await actor(
			"google.recoverSend",
			() =>
				delivery.recover(
					{ attemptId: unknown.id, version: unknown.version, action: "check" },
					actorId,
				),
			true,
		);
		expect(review).toMatchObject({ outcome: "CHECKED" });
		expect(JSON.stringify(review)).not.toContain("Confidential");
	});
	test("download revocation blocks copied snapshot bytes while retaining readable details", async () => {
		const attempt = await submission("ACCEPTED");
		const file = attempt.attachments[0];
		if (!file) throw new Error("Synthetic snapshot file missing.");
		await grant(true, false);
		expect(
			(
				await actor("google.sendAttempt", () =>
					delivery.detail(attempt.id, actorId),
				)
			).body,
		).toBe("Confidential forwarded source");
		await expect(
			actor("google.attemptAttachment", () =>
				delivery.attachment(attempt.id, file.id, actorId),
			),
		).rejects.toThrow();
	});
	test("partial retry retains original provenance and remains subject to download revocation", async () => {
		const partial = await submission("PARTIAL");
		const result = await actor(
			"google.recoverSend",
			() =>
				delivery.recover(
					{
						attemptId: partial.id,
						version: partial.version,
						action: "retry-rejected",
					},
					actorId,
				),
			true,
		);
		if (!("outcome" in result) || result.outcome !== "DRAFT_CREATED")
			throw new Error("Expected synthetic partial retry draft.");
		const retry = await db.emailDraft.findUniqueOrThrow({
			where: { id: result.draftId },
			include: { attachments: true },
		});
		expect(retry.attachments[0]?.sourceMessageId).toBe(sourceId);
		expect(retry.to).toEqual([{ email: "rejected@example.test", name: null }]);
		await grant(true, false);
		await expect(
			actor(
				"google.sendDraft",
				() => assertMailDraftAttachmentSources(guarded, actorId, retry),
				true,
			),
		).rejects.toThrow();
	});
	test("partial retry refuses to copy content after read or download revocation", async () => {
		for (const canRead of [true, false]) {
			const partial = await submission("PARTIAL");
			await grant(canRead, false);
			const draftCount = await db.emailDraft.count({
				where: { userId: actorId },
			});
			await expect(
				actor(
					"google.recoverSend",
					() =>
						delivery.recover(
							{
								attemptId: partial.id,
								version: partial.version,
								action: "retry-rejected",
							},
							actorId,
						),
					true,
				),
			).rejects.toThrow();
			expect(await db.emailDraft.count({ where: { userId: actorId } })).toBe(
				draftCount,
			);
			const unchanged = await db.emailSendAttempt.findUniqueOrThrow({
				where: { id: partial.id },
			});
			expect(unchanged).toMatchObject({
				outcome: "PARTIAL",
				resolution: null,
				version: partial.version,
			});
		}
	});
	test("accepted submission remains accepted while source revocation defers local recording", async () => {
		const attempt = await submission("ACCEPTED");
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { archivedAt: null, archivedThreadId: null },
		});
		const archivedCount = archivedSnapshots.length;
		await grant(false, false);
		await expect(
			actor(
				"google.recoverSend",
				() => delivery.archive(attempt.id, actorId),
				true,
			),
		).rejects.toThrow();
		expect(archivedSnapshots.length).toBe(archivedCount);
		expect(
			await db.emailSendAttempt.findUniqueOrThrow({
				where: { id: attempt.id },
			}),
		).toMatchObject({ outcome: "ACCEPTED", archivedAt: null });
		await grant(true, true);
		expect(
			await actor(
				"google.recoverSend",
				() => delivery.archive(attempt.id, actorId),
				true,
			),
		).toMatchObject({ status: "SENT" });
		expect(archivedSnapshots.length).toBe(archivedCount + 1);
		expect(
			await db.emailSendAttempt.findUniqueOrThrow({
				where: { id: attempt.id },
			}),
		).toMatchObject({ outcome: "ACCEPTED", archivedThreadId: sourceThreadId });
	});
	test("metadata confirmation and partial resolution remain available after source revocation", async () => {
		const unknown = await submission("UNKNOWN");
		const partial = await submission("PARTIAL");
		await grant(false, false);
		const archivedCount = archivedSnapshots.length;
		expect(
			await actor(
				"google.recoverSend",
				() =>
					delivery.recover(
						{
							attemptId: unknown.id,
							version: unknown.version,
							action: "confirm-sent",
							acknowledgment: "VERIFIED_ALL_RECIPIENTS",
						},
						actorId,
					),
				true,
			),
		).toMatchObject({ outcome: "ACCEPTED" });
		expect(
			await db.emailSendAttempt.findUniqueOrThrow({
				where: { id: unknown.id },
			}),
		).toMatchObject({
			outcome: "ACCEPTED",
			archivedAt: null,
			resolution: "OWNER_CONFIRMED_ACCEPTED",
		});
		expect(archivedSnapshots.length).toBe(archivedCount);
		expect(
			await actor(
				"google.recoverSend",
				() =>
					delivery.recover(
						{
							attemptId: partial.id,
							version: partial.version,
							action: "resolve-partial",
							acknowledgment: "HANDLED_PARTIAL_RECIPIENTS",
						},
						actorId,
					),
				true,
			),
		).toMatchObject({ outcome: "PARTIAL_HANDLED" });
		expect(
			await db.emailSendAttempt.findUniqueOrThrow({
				where: { id: partial.id },
			}),
		).toMatchObject({
			outcome: "PARTIAL",
			resolution: "OWNER_HANDLED_PARTIAL",
		});
	});
	test("archiving holds the shared permission lock until frozen content is recorded", async () => {
		const attempt = await submission("ACCEPTED");
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { archivedAt: null, archivedThreadId: null },
		});
		onArchive = async () => {
			await expect(
				db.$transaction(async (tx) => {
					await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '250ms'");
					await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
				}),
			).rejects.toThrow();
		};
		try {
			expect(
				await actor(
					"google.recoverSend",
					() => delivery.archive(attempt.id, actorId),
					true,
				),
			).toMatchObject({ status: "SENT" });
		} finally {
			onArchive = undefined;
		}
		await grant(false, false);
		await expect(
			actor("google.sendAttempt", () => delivery.detail(attempt.id, actorId)),
		).rejects.toThrow();
	});
	test("real outbound recording archives the frozen body and attachment once under the permission lock", async () => {
		const attempt = await submission("ACCEPTED");
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { archivedAt: null, archivedThreadId: null },
		});
		const realDelivery = new MailDelivery(
			guarded,
			new ConversationService(
				guarded,
				{} as never,
				new ActivityStampService(guarded),
				new MailOrganizationService(guarded, access),
			),
		);
		const result = await actor(
			"google.recoverSend",
			() =>
				realDelivery.recover(
					{
						attemptId: attempt.id,
						version: attempt.version,
						action: "archive",
					},
					actorId,
				),
			true,
		);
		if (!("threadId" in result))
			throw new Error("Expected a locally archived sent message.");
		const saved = await db.emailMessage.findUniqueOrThrow({
			where: { rfcMessageId: attempt.messageId },
			include: { attachments: true, syncs: true },
		});
		expect(saved).toMatchObject({
			threadId: result.threadId,
			direction: "OUTBOUND",
			body: "Confidential forwarded source",
			fromEmail: "owner@example.test",
		});
		expect(saved.attachments[0]?.content).toEqual(new Uint8Array([1, 2, 3]));
		expect(saved.syncs.map((copy) => copy.userId).sort()).toEqual(
			[...users].sort(),
		);
		expect(
			await db.activity.count({
				where: { emailThreadId: result.threadId, createdById: actorId },
			}),
		).toBe(1);
		expect(
			await actor(
				"google.recoverSend",
				() => realDelivery.archive(attempt.id, actorId),
				true,
			),
		).toMatchObject({ status: "SENT", threadId: result.threadId });
		expect(
			await db.emailMessage.count({
				where: { rfcMessageId: attempt.messageId },
			}),
		).toBe(1);
		expect(
			await db.emailSendAttempt.findUniqueOrThrow({
				where: { id: attempt.id },
			}),
		).toMatchObject({ outcome: "ACCEPTED", archivedThreadId: result.threadId });
		await expect(
			actor(
				"google.recoverSend",
				() =>
					realDelivery.recover(
						{
							attemptId: attempt.id,
							version: attempt.version,
							action: "archive",
						},
						actorId,
					),
				true,
			),
		).rejects.toThrow("The submission changed");
	});
	test("disabling an owned mailbox does not hide historical own content or new upload bytes", async () => {
		const attempt = await submission("ACCEPTED", false);
		const file = attempt.attachments[0];
		if (!file) throw new Error("Synthetic personal upload missing.");
		expect(
			(
				await actor("google.sendAttempt", () =>
					delivery.detail(attempt.id, actorId),
				)
			).body,
		).toBe("Own historical content");
		expect(
			(
				await actor("google.attemptAttachment", () =>
					delivery.attachment(attempt.id, file.id, actorId),
				)
			).content,
		).toEqual(Buffer.from([1, 2, 3]));
	});
});
