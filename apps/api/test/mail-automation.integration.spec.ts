import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmdirSync,
	unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { db, Prisma } from "@crm/db";
import { RESOURCE_ACTIONS } from "@crm/db/access-policy";
import { plainMailDocument, renderMailDocument } from "@crm/db/mail-content";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	contentVersion,
	DRAFT_SELECT,
	EmailDraftService,
} from "../src/google/email-draft.service";
import { MailComposeService } from "../src/google/mail-compose.service";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
import { MailSendJobsService } from "../src/mail-automation/mail-send-jobs.service";
import { MailTrackingService } from "../src/mail-automation/mail-tracking.service";
import { mailImportOptions } from "../src/mail-import/mail-import.contracts";
import { MailImportService } from "../src/mail-import/mail-import.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailOrganizationService } from "../src/mail-organization/mail-organization.service";
import { MailSubmissionError } from "../src/zoho/mail-submission";
import type { ZohoMailDraft } from "../src/zoho/zoho-smtp.service";
import { syntheticEml, syntheticMultipart } from "./mail-import-fixtures";

import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const isolated = true;
const suite = describe;
const run = `mail-automation-${randomUUID()}`;
const actorId = `${run}-actor`;
const ownerId = `${run}-owner`;
const accountId = `${run}-account`;
const roleId = `${run}-role`;
const sender = "sender@example.test";
const users = [actorId, ownerId];
const threads: string[] = [];
const smtpCalls: ZohoMailDraft[] = [];
let submissionError: MailSubmissionError | undefined;
let onSubmission: (() => Promise<void>) | undefined;
let priorPolicy: { enabled: boolean; version: number } | null;
const priorSending = process.env.MAIL_SENDING_ENABLED;
const priorQueue = process.env.MAIL_SEND_QUEUE_ENABLED;
const priorTracking = process.env.MAIL_TRACKING_PUBLIC_URL;
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const drafts = new EmailDraftService(
	guarded,
	{
		async send(_userId: string, draft: ZohoMailDraft) {
			smtpCalls.push(draft);
			await onSubmission?.();
			if (submissionError) throw submissionError;
			if (!draft.messageId) throw new Error("Missing frozen Message-ID.");
			return {
				messageId: draft.messageId,
				from: draft.expectedMailbox?.fromEmail ?? sender,
				to: draft.to,
				subject: draft.subject,
				accepted: draft.to,
				rejected: [],
			};
		},
	} as never,
	{
		async recordOutbound(
			input: {
				messageId: string;
				subject: string;
				body: string;
				fromEmail: string;
				sentAt: Date;
			},
			userId: string,
		) {
			const thread = await guarded.emailThread.create({
				data: {
					rootMessageId: input.messageId,
					subject: input.subject,
					firstMessageAt: input.sentAt,
					lastMessageAt: input.sentAt,
					messageCount: 1,
				},
			});
			threads.push(thread.id);
			const message = await guarded.emailMessage.create({
				data: {
					threadId: thread.id,
					rfcMessageId: input.messageId,
					direction: "OUTBOUND",
					fromEmail: input.fromEmail,
					recipients: [],
					body: input.body,
					sentAt: input.sentAt,
					syncs: {
						create: { userId, source: "fixture", mailboxAccountId: accountId },
					},
				},
			});
			return { id: message.id, threadId: thread.id };
		},
	} as never,
);
const jobs = new MailSendJobsService(guarded, drafts, access);
const tracking = new MailTrackingService(guarded, access);

beforeAll(async () => {
	if (!isolated) return;
	priorPolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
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
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
	}
	await db.mailboxAccount.create({
		data: {
			id: accountId,
			userId: actorId,
			provider: "ZOHO",
			email: sender,
			smtpHost: "smtp.zoho.com",
			encryptedPassword: "synthetic-not-a-password",
			imapHost: "imap.zoho.com",
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
});

beforeEach(async () => {
	if (!isolated) return;
	process.env.MAIL_SENDING_ENABLED = "true";
	process.env.MAIL_SEND_QUEUE_ENABLED = "true";
	process.env.MAIL_TRACKING_PUBLIC_URL = "https://tracking.example.test";
	smtpCalls.length = 0;
	submissionError = undefined;
	onSubmission = undefined;
	await db.mailSendJob.deleteMany({ where: { userId: { in: users } } });
	await db.mailBulkJob.deleteMany({ where: { userId: { in: users } } });
	await db.emailDraft.deleteMany({ where: { userId: { in: users } } });
	await db.mailboxAccount.update({
		where: { id: accountId },
		data: { userId: actorId, enabled: true, provider: "ZOHO", version: 0 },
	});
	await db.mailboxAccountGrant.deleteMany({
		where: { mailboxAccountId: accountId },
	});
});

afterEach(() => {
	if (priorSending === undefined) delete process.env.MAIL_SENDING_ENABLED;
	else process.env.MAIL_SENDING_ENABLED = priorSending;
	if (priorQueue === undefined) delete process.env.MAIL_SEND_QUEUE_ENABLED;
	else process.env.MAIL_SEND_QUEUE_ENABLED = priorQueue;
	if (priorTracking === undefined) delete process.env.MAIL_TRACKING_PUBLIC_URL;
	else process.env.MAIL_TRACKING_PUBLIC_URL = priorTracking;
});

afterAll(async () => {
	if (!isolated) return;
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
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
	await db.$disconnect();
});

async function fixture(
	options: {
		rich?: boolean;
		empty?: boolean;
		tracked?: boolean;
		readReceipt?: boolean;
	} = {},
) {
	const document = plainMailDocument("Hello {{name}} at {{company}}");
	const rendered = renderMailDocument(document);
	const draft = await db.emailDraft.create({
		data: {
			userId: actorId,
			senderOwnerId: actorId,
			senderAccountId: accountId,
			to: options.empty
				? []
				: [{ email: "recipient@example.test", name: "Recipient" }],
			cc: [],
			bcc: [],
			subject: "Offer for {{name}}",
			body: rendered.text,
			bodyHtml: options.rich ? rendered.html : null,
			editorDocument: options.rich
				? (document as unknown as Prisma.InputJsonValue)
				: Prisma.JsonNull,
			trackingRequested: options.tracked ?? false,
			readReceiptRequested: options.readReceipt ?? false,
		},
		select: DRAFT_SELECT,
	});
	return {
		draft,
		input: {
			draftId: draft.id,
			contentVersion: contentVersion(draft),
			attachmentIds: [],
			expectedSender: sender,
			scheduledAt: new Date(Date.now() + 120_000).toISOString(),
		},
	};
}

async function actor<T>(operation: () => Promise<T>, mutation = true) {
	const context = await access.requestContext(
		actorId,
		mutation ? "mailAutomation.scheduleSend" : "mailAutomation.jobsList",
		mutation,
	);
	return context ? withAccess(context, operation) : operation();
}

async function delegatedOriginal(attachment = false) {
	await db.mailboxAccount.update({
		where: { id: accountId },
		data: { userId: ownerId },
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
	const sentAt = new Date();
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${run}-${randomUUID()}@example.test`,
			firstMessageAt: sentAt,
			lastMessageAt: sentAt,
			messageCount: 1,
		},
	});
	threads.push(thread.id);
	return db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: `${run}-${randomUUID()}@example.test`,
			syncedByUserId: ownerId,
			direction: "INBOUND",
			fromEmail: "private-buyer@example.test",
			recipients: [{ email: sender, kind: "to" }],
			subject: "Secret delegated subject",
			body: "Secret delegated message",
			sentAt,
			syncs: {
				create: {
					userId: ownerId,
					mailboxAccountId: accountId,
					source: "fixture",
				},
			},
			...(attachment
				? {
						attachments: {
							create: {
								filename: "private.pdf",
								mimeType: "application/pdf",
								content: Buffer.from("original-pdf"),
								size: 12,
							},
						},
					}
				: {}),
		},
	});
}

async function forwarded(attachment = false) {
	const original = await delegatedOriginal(attachment);
	const library = new MailLibraryService(guarded);
	const composer = new MailComposeService(guarded, drafts, library);
	const started = await actor(() =>
		composer.start(
			{
				mode: "FORWARD",
				messageId: original.id,
				mailboxAccountId: accountId,
				omitAttachmentIds: [],
			},
			actorId,
		),
	);
	await db.emailDraft.update({
		where: { id: started.draft.id },
		data: { to: [{ email: "recipient@example.test", name: "Recipient" }] },
	});
	const draft = await db.emailDraft.findUniqueOrThrow({
		where: { id: started.draft.id },
		select: DRAFT_SELECT,
	});
	return {
		original,
		draft,
		input: {
			draftId: draft.id,
			contentVersion: contentVersion(draft),
			attachmentIds: draft.attachments.map((file) => file.id),
			expectedSender: sender,
			scheduledAt: new Date(Date.now() + 120_000).toISOString(),
		},
	};
}

async function newDelegatedDraft(tracked = false) {
	const composer = new MailComposeService(
		guarded,
		drafts,
		new MailLibraryService(guarded),
	);
	const started = await actor(() =>
		composer.start(
			{ mode: "NEW", mailboxAccountId: accountId, omitAttachmentIds: [] },
			actorId,
		),
	);
	return actor(() =>
		drafts.save(
			{
				draftId: started.draft.id,
				expectedContentVersion: started.draft.contentVersion,
				to: [{ email: "recipient@example.test", name: "Recipient" }],
				cc: [],
				bcc: [],
				subject: "Personally authored send-only mail",
				body: "Personally authored content",
				editorDocument: plainMailDocument("Personally authored content"),
				trackingRequested: tracked,
			},
			actorId,
		),
	);
}

function boundedChildExit(child: ChildProcess, label: string) {
	return new Promise<number | null>((resolve, reject) => {
		const timer = setTimeout(() => {
			child.kill("SIGKILL");
			reject(new Error(`${label} did not exit within 15 seconds.`));
		}, 15_000);
		child.once("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.once("exit", (code) => {
			clearTimeout(timer);
			resolve(code);
		});
	});
}

suite("durable scheduled mail and tracking", () => {
	it("allows send-only delegates to read, save and send their own new draft without exposing source mail", async () => {
		const original = await delegatedOriginal();
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canRead: false, canDownload: false, version: { increment: 1 } },
		});
		const saved = await newDelegatedDraft(true);
		expect(saved.senderAccountId).toBe(accountId);
		expect(saved.senderOwnerId).toBe(ownerId);
		expect(saved.composeMode).toBe("NEW");
		expect(saved.originMessageId).toBeNull();
		expect(saved.threadId).toBeNull();
		expect((await actor(() => drafts.get(saved.id, actorId), false)).body).toBe(
			"Personally authored content",
		);
		expect(
			(await actor(() => drafts.list(actorId), false)).some(
				(row) => row.id === saved.id,
			),
		).toBe(true);
		const composer = new MailComposeService(
			guarded,
			drafts,
			new MailLibraryService(guarded),
		);
		await expect(
			actor(() =>
				composer.start(
					{
						mode: "REPLY",
						messageId: original.id,
						mailboxAccountId: accountId,
						omitAttachmentIds: [],
					},
					actorId,
				),
			),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			drafts.save(
				{
					draftId: saved.id,
					expectedContentVersion: saved.contentVersion,
					threadId: original.threadId,
					to: saved.to,
					cc: [],
					bcc: [],
					subject: saved.subject,
					body: saved.body,
					editorDocument: saved.editorDocument,
				},
				actorId,
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		const sent = await actor(() => drafts.send(saved.id, actorId));
		expect(sent.status).toBe("SENT");
		expect(smtpCalls).toHaveLength(1);
		expect(smtpCalls[0]?.inReplyTo).toBeUndefined();
		const history = await actor(() => drafts.get(saved.id, actorId), false);
		expect(history.threadId).toBeNull();
		expect(history.body).toBe("Personally authored content");
		const attempt = await db.emailSendAttempt.findFirstOrThrow({
			where: { draftId: saved.id, userId: actorId },
			include: { tracking: true },
		});
		expect(attempt.archivedThreadId).toBe(sent.threadId);
		expect(
			(await actor(() => tracking.list(actorId), false)).find(
				(row) => row.attemptId === attempt.id,
			)?.subject,
		).toBe(saved.subject);
		const tracked = attempt.tracking;
		if (!tracked) throw new Error("Missing new-mail tracking fixture.");
		expect(
			(await actor(() => tracking.detail(actorId, tracked.id), false)).id,
		).toBe(tracked.id);
	});

	it("queues send-only new drafts and blocks an old frozen job after its send grant is revoked", async () => {
		await delegatedOriginal();
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canRead: false, canDownload: false, version: { increment: 1 } },
		});
		const first = await newDelegatedDraft();
		const pending = (draft: typeof first) => ({
			draftId: draft.id,
			contentVersion: draft.contentVersion,
			attachmentIds: [],
			expectedSender: sender,
			scheduledAt: new Date(Date.now() + 120_000).toISOString(),
		});
		const accepted = await actor(() => jobs.schedule(actorId, pending(first)));
		expect(
			(await actor(() => jobs.list(actorId), false)).jobs.find(
				(row) => row.id === accepted.id,
			)?.contentHidden,
		).toBe(false);
		await jobs.runDue(new Date(Date.now() + 180_000));
		expect(smtpCalls).toHaveLength(1);
		expect(
			(await jobs.list(actorId)).jobs.find((row) => row.id === accepted.id)
				?.status,
		).toBe("SENT");
		const next = await newDelegatedDraft();
		const frozen = await actor(() => jobs.schedule(actorId, pending(next)));
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canSend: false, version: { increment: 1 } },
		});
		expect((await actor(() => drafts.get(next.id, actorId), false)).body).toBe(
			next.body,
		);
		await jobs.runDue(new Date(Date.now() + 180_000));
		expect(smtpCalls).toHaveLength(1);
		expect(
			(await jobs.list(actorId)).jobs.find((row) => row.id === frozen.id)
				?.status,
		).toBe("BLOCKED");
		await expect(
			actor(() => drafts.send(next.id, actorId)),
		).rejects.toBeInstanceOf(NotFoundException);
	});

	it("imports an original bracketed RFC id, replies through the composer and submits the original headers", async () => {
		const storage = mkdtempSync(join(tmpdir(), "crm-automation-import-reply-"));
		const previousStorage = process.env.MAIL_IMPORT_STORAGE_DIR;
		process.env.MAIL_IMPORT_STORAGE_DIR = storage;
		const imports = new MailImportService(
			guarded,
			access,
			new MailIngestionService(
				guarded,
				new ActivityStampService(guarded),
				{
					mailReceived: async () => {
						throw new Error("Historical import must skip automation.");
					},
				} as never,
				new MailOrganizationService(guarded, access),
			),
		);
		try {
			const originalId = `${run}-original-${randomUUID()}@example.test`;
			const multipart = syntheticMultipart(
				syntheticEml(originalId),
				"reply.eml",
			);
			const context = await access.requestContext(
				actorId,
				"mailImport.upload",
				true,
			);
			if (!context) throw new Error("Expected an import access context.");
			const uploaded = await withAccess(context, () =>
				imports.upload(
					actorId,
					Readable.from([multipart.buffer]),
					multipart.headers,
					mailImportOptions.parse({ mailboxAccountId: accountId }),
				),
			);
			expect(await imports.runNext(uploaded.id)).toBe(true);
			const entry = await db.mailImportEntry.findFirstOrThrow({
				where: { jobId: uploaded.id },
			});
			expect(entry.status).toBe("IMPORTED");
			const original = await db.emailMessage.findUniqueOrThrow({
				where: { id: entry.messageId ?? "" },
			});
			expect(original.originalRfcMessageId).toBe(`<${originalId}>`);
			expect(original.rfcMessageId).not.toBe(originalId);
			const composer = new MailComposeService(
				guarded,
				drafts,
				new MailLibraryService(guarded),
			);
			const started = await actor(() =>
				composer.start(
					{
						mode: "REPLY",
						messageId: original.id,
						mailboxAccountId: accountId,
						omitAttachmentIds: [],
					},
					actorId,
				),
			);
			expect(started.draft.inReplyTo).toBe(`<${originalId}>`);
			expect(started.draft.references).toContain(`<${originalId}>`);
			expect(
				(await actor(() => drafts.get(started.draft.id, actorId), false))
					.originMessageId,
			).toBe(original.id);
			expect(
				(await actor(() => drafts.send(started.draft.id, actorId))).status,
			).toBe("SENT");
			expect(smtpCalls).toHaveLength(1);
			expect(smtpCalls[0]?.inReplyTo).toBe(`<${originalId}>`);
			expect(smtpCalls[0]?.references).toContain(`<${originalId}>`);
			expect(smtpCalls[0]?.references).not.toContain(original.rfcMessageId);
			expect(smtpCalls[0]?.to).toEqual(["buyer@example.test"]);
		} finally {
			imports.onModuleDestroy();
			await db.mailImportJob.deleteMany({ where: { userId: actorId } });
			await db.activity.deleteMany({ where: { createdById: actorId } });
			await db.emailThread.deleteMany({
				where: {
					messages: {
						some: {
							syncs: {
								some: { userId: actorId, source: { startsWith: "import:" } },
							},
						},
					},
				},
			});
			for (const file of readdirSync(storage)) unlinkSync(join(storage, file));
			rmdirSync(storage);
			if (previousStorage === undefined)
				delete process.env.MAIL_IMPORT_STORAGE_DIR;
			else process.env.MAIL_IMPORT_STORAGE_DIR = previousStorage;
		}
	}, 30_000);

	it("the database guard excludes other users' new personal mail models", async () => {
		await db.mailPreference.create({
			data: {
				userId: ownerId,
				settings: { secret: "other-user-private-setting" },
			},
		});
		await db.mailQuickText.create({
			data: {
				userId: ownerId,
				name: "Private",
				content: "other-user-private-text",
			},
		});
		await db.mailFolder.create({ data: { userId: ownerId, name: "Private" } });
		await db.mailRule.create({
			data: { userId: ownerId, name: "Private", conditions: [], actions: [] },
		});
		const context = await access.requestContext(
			actorId,
			"mailAutomation.jobsList",
			false,
		);
		if (!context) throw new Error("Expected an enabled permission context.");
		await withAccess(context, async () => {
			expect(await guarded.mailPreference.findMany()).toEqual([]);
			expect(await guarded.mailQuickText.findMany()).toEqual([]);
			expect(await guarded.mailFolder.findMany()).toEqual([]);
			expect(await guarded.mailRule.findMany()).toEqual([]);
			expect(
				await guarded.mailQuickText.updateMany({
					where: { userId: ownerId },
					data: { content: "overwrite" },
				}),
			).toEqual({ count: 0 });
		});
		expect(
			(await db.mailQuickText.findFirstOrThrow({ where: { userId: ownerId } }))
				.content,
		).toBe("other-user-private-text");
	});

	it("enforces 100 total recipients at direct and scheduled submission while preserving older drafts", async () => {
		const { draft, input } = await fixture();
		const makeRecipients = (field: string, count: number) =>
			Array.from({ length: count }, (_, index) => ({
				email: `${field}-${index}@example.test`,
				name: null,
			}));
		const saved = await actor(() =>
			drafts.save(
				{
					draftId: draft.id,
					expectedContentVersion: input.contentVersion,
					to: makeRecipients("to", 98),
					cc: makeRecipients("cc", 1),
					bcc: makeRecipients("bcc", 2),
					subject: draft.subject,
					body: draft.body,
				},
				actorId,
			),
		);
		expect(
			(await actor(() => drafts.get(draft.id, actorId), false)).bcc,
		).toHaveLength(2);
		await expect(
			actor(() => drafts.send(draft.id, actorId, saved.contentVersion)),
		).rejects.toThrow("100 addresses combined");
		await expect(
			actor(() =>
				jobs.schedule(actorId, {
					...input,
					contentVersion: saved.contentVersion,
				}),
			),
		).rejects.toThrow("100 addresses combined");
		expect(smtpCalls).toHaveLength(0);
		const reduced = await actor(() =>
			drafts.save(
				{
					draftId: draft.id,
					expectedContentVersion: saved.contentVersion,
					to: saved.to,
					cc: saved.cc,
					bcc: saved.bcc.slice(0, 1),
					subject: saved.subject,
					body: saved.body,
				},
				actorId,
			),
		);
		await expect(
			actor(() =>
				jobs.schedule(actorId, {
					...input,
					contentVersion: reduced.contentVersion,
				}),
			),
		).resolves.toMatchObject({ status: "PENDING" });
	});

	it("carries explicit options through the queue and applies private work only after acceptance", async () => {
		const { draft, input } = await fixture();
		const saved = await actor(() =>
			drafts.save(
				{
					draftId: draft.id,
					expectedContentVersion: input.contentVersion,
					to: [{ email: "recipient@example.test" }],
					cc: [],
					bcc: [],
					subject: draft.subject,
					body: draft.body,
					urgent: true,
					markPending: true,
					privateNote: "Internal fixture note",
				},
				actorId,
			),
		);
		expect(saved).toMatchObject({
			urgent: true,
			markPending: true,
			privateNote: "Internal fixture note",
		});
		expect(saved.contentVersion).not.toBe(input.contentVersion);
		await actor(() =>
			jobs.schedule(actorId, {
				...input,
				contentVersion: saved.contentVersion,
			}),
		);
		expect(smtpCalls).toHaveLength(0);
		await jobs.runDue(new Date(Date.parse(input.scheduledAt) + 1000));
		expect(smtpCalls).toHaveLength(1);
		expect(smtpCalls[0]?.urgent).toBe(true);
		expect(smtpCalls[0]?.body).not.toContain("Internal fixture note");
		const attempt = await db.emailSendAttempt.findFirstOrThrow({
			where: { draftId: draft.id },
		});
		expect(attempt.outcome).toBe("ACCEPTED");
		const message = await db.emailMessage.findUniqueOrThrow({
			where: { rfcMessageId: attempt.messageId },
		});
		expect(
			await db.mailWork.findUnique({ where: { threadId: message.threadId } }),
		).toMatchObject({
			ownerId: actorId,
			status: "NEEDS_REPLY",
		});
		expect(
			await db.mailPersonalState.findMany({
				where: { messageId: message.id },
				select: { userId: true, privateNote: true },
			}),
		).toEqual([{ userId: actorId, privateNote: "Internal fixture note" }]);
	});

	it("freezes drafts and attachments until a pending job is canceled", async () => {
		const { draft, input } = await fixture();
		const job = await actor(() => jobs.schedule(actorId, input));
		await expect(
			drafts.save(
				{
					draftId: draft.id,
					expectedContentVersion: input.contentVersion,
					to: [{ email: "recipient@example.test" }],
					cc: [],
					bcc: [],
					subject: "Changed",
					body: "Changed",
				},
				actorId,
			),
		).rejects.toThrow("Cancel");
		await expect(
			drafts.addAttachment(
				{ draftId: draft.id, filename: "a.txt", contentBase64: "YQ==" },
				actorId,
			),
		).rejects.toThrow("Cancel");
		await expect(drafts.remove(draft.id, actorId)).rejects.toThrow("Cancel");
		await expect(drafts.send(draft.id, actorId)).rejects.toThrow("Cancel");
		await jobs.cancel(actorId, job.id, job.version);
		expect(await jobs.runDue(new Date(Date.now() + 180_000))).toBe(0);
		expect(smtpCalls).toHaveLength(0);
		expect((await drafts.get(draft.id, actorId)).status).toBe("DRAFT");
	});

	it("rejects a stale draft, attachment snapshot or sender without creating a job", async () => {
		const { input } = await fixture();
		await expect(
			jobs.schedule(actorId, { ...input, contentVersion: "f".repeat(64) }),
		).rejects.toThrow("changed");
		await expect(
			jobs.schedule(actorId, { ...input, attachmentIds: ["missing"] }),
		).rejects.toThrow("changed");
		await expect(
			jobs.schedule(actorId, {
				...input,
				expectedSender: "other@example.test",
			}),
		).rejects.toThrow("identity");
		expect(await db.mailSendJob.count({ where: { userId: actorId } })).toBe(0);
	});

	it("only one worker submits a due job, and later polling does not resend", async () => {
		const { input } = await fixture();
		await actor(() => jobs.schedule(actorId, input));
		const now = new Date(Date.now() + 180_000);
		await Promise.all([jobs.runDue(now), jobs.runDue(now)]);
		expect(smtpCalls).toHaveLength(1);
		expect((await jobs.list(actorId)).jobs[0]?.status).toBe("SENT");
		await jobs.runDue(now);
		expect(smtpCalls).toHaveLength(1);
	});

	it("scheduled sends retain the independent read receipt request in the frozen attempt", async () => {
		const { draft, input } = await fixture({
			readReceipt: true,
			tracked: false,
		});
		await actor(() => jobs.schedule(actorId, input));
		await jobs.runDue(new Date(Date.now() + 180_000));
		expect(smtpCalls).toHaveLength(1);
		expect(smtpCalls[0]?.readReceiptRequested).toBe(true);
		const attempt = await db.emailSendAttempt.findFirstOrThrow({
			where: { draftId: draft.id },
			select: { snapshot: true },
		});
		expect(attempt.snapshot).toMatchObject({
			readReceiptRequested: true,
			trackingRequested: false,
		});
	});
	it("does not submit before the chosen time", async () => {
		const { input } = await fixture();
		await jobs.schedule(actorId, input);
		expect(await jobs.runDue()).toBe(0);
		expect(smtpCalls).toHaveLength(0);
	});

	it("blocks an account change before it reaches the transport", async () => {
		const { input } = await fixture();
		await jobs.schedule(actorId, input);
		await db.mailboxAccount.update({
			where: { id: accountId },
			data: { version: { increment: 1 } },
		});
		await jobs.runDue(new Date(Date.now() + 180_000));
		expect(smtpCalls).toHaveLength(0);
		expect((await jobs.list(actorId)).jobs[0]?.status).toBe("BLOCKED");
	});

	it("a revoke and regrant still invalidates the old authorization snapshot", async () => {
		await db.mailboxAccount.update({
			where: { id: accountId },
			data: { userId: ownerId },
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
		const { draft, input } = await fixture();
		await db.emailDraft.update({
			where: { id: draft.id },
			data: { senderOwnerId: ownerId },
		});
		const updated = await db.emailDraft.findUniqueOrThrow({
			where: { id: draft.id },
			select: DRAFT_SELECT,
		});
		await actor(() =>
			jobs.schedule(actorId, {
				...input,
				contentVersion: contentVersion(updated),
			}),
		);
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canSend: false, version: { increment: 1 } },
		});
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canSend: true, version: { increment: 1 } },
		});
		await jobs.runDue(new Date(Date.now() + 180_000));
		expect(smtpCalls).toHaveLength(0);
		expect((await jobs.list(actorId)).jobs[0]?.status).toBe("BLOCKED");
	});

	for (const outcome of ["uncertain", "partial"] as const) {
		it(`keeps ${outcome} submissions for review across worker restarts`, async () => {
			const { input } = await fixture();
			await jobs.schedule(actorId, input);
			submissionError = new MailSubmissionError(outcome);
			const now = new Date(Date.now() + 180_000);
			await jobs.runDue(now);
			expect((await jobs.list(actorId)).jobs[0]?.status).toBe("REVIEW");
			await new MailSendJobsService(guarded, drafts, access).runDue(now);
			expect(smtpCalls).toHaveLength(1);
		});
	}

	it("recovers an expired claim with no submission attempt exactly once", async () => {
		const { input } = await fixture();
		const job = await jobs.schedule(actorId, input);
		await db.mailSendJob.update({
			where: { id: job.id },
			data: {
				status: "RUNNING",
				leaseId: "dead-worker",
				leaseUntil: new Date(0),
			},
		});
		await new MailSendJobsService(guarded, drafts, access).runDue(
			new Date(Date.now() + 180_000),
		);
		expect(smtpCalls).toHaveLength(1);
		expect((await jobs.list(actorId)).jobs[0]?.status).toBe("SENT");
	});

	it("cannot cancel a running task or cancel another person's task", async () => {
		const { input } = await fixture();
		const job = await jobs.schedule(actorId, input);
		await expect(jobs.cancel(ownerId, job.id, job.version)).rejects.toThrow(
			"started",
		);
		await db.mailSendJob.update({
			where: { id: job.id },
			data: {
				status: "RUNNING",
				leaseId: "active-worker",
				leaseUntil: new Date(Date.now() + 100_000),
			},
		});
		await expect(jobs.cancel(actorId, job.id, job.version)).rejects.toThrow(
			"started",
		);
	});

	it("creates individual bulk snapshots and enforces the interval after claiming", async () => {
		const { input } = await fixture({ rich: true, empty: true });
		const result = await jobs.bulkSend(actorId, {
			...input,
			intervalSeconds: 30,
			stopOnError: true,
			recipients: [
				{ email: "one@example.test", name: "Alice", company: "First" },
				{ email: "two@example.test", name: "Bob", company: "Second" },
			],
		});
		const copies = await db.mailSendJob.findMany({
			where: { bulkId: result.bulkId },
			include: { draft: true },
		});
		expect(copies).toHaveLength(2);
		expect(copies.map((row) => row.draft.body).sort()).toEqual([
			"Hello Alice at First",
			"Hello Bob at Second",
		]);
		const now = new Date(Date.now() + 180_000);
		await jobs.runDue(now);
		expect(smtpCalls).toHaveLength(1);
		await jobs.runDue(new Date(now.getTime() + 29_000));
		expect(smtpCalls).toHaveLength(1);
		await jobs.runDue(new Date(now.getTime() + 31_000));
		expect(smtpCalls).toHaveLength(2);
		expect((await jobs.list(actorId)).bulk[0]?.status).toBe("COMPLETE");
	});

	it("bulk cancellation cancels every message that has not started", async () => {
		const { input } = await fixture();
		const result = await jobs.bulkSend(actorId, {
			...input,
			intervalSeconds: 30,
			stopOnError: true,
			recipients: [
				{ email: "one@example.test", name: "", company: "" },
				{ email: "two@example.test", name: "", company: "" },
			],
		});
		await jobs.bulkAction(actorId, result.bulkId, 0, "cancel");
		await jobs.runDue(new Date(Date.now() + 180_000));
		expect(smtpCalls).toHaveLength(0);
		expect(
			(await jobs.list(actorId)).jobs.every((job) => job.status === "CANCELED"),
		).toBe(true);
	});

	it("pages every bulk recipient without accepting another user's bulk or cursor", async () => {
		const { input } = await fixture({ empty: true });
		const result = await jobs.bulkSend(actorId, {
			...input,
			intervalSeconds: 30,
			stopOnError: true,
			recipients: ["one", "two", "three"].map((name) => ({
				email: `${name}@example.test`,
				name,
				company: "",
			})),
		});
		const first = await jobs.bulkItems(actorId, {
			bulkId: result.bulkId,
			limit: 2,
		});
		expect(first.items).toHaveLength(2);
		expect(first.nextCursor).not.toBeNull();
		const second = await jobs.bulkItems(actorId, {
			bulkId: result.bulkId,
			cursor: first.nextCursor ?? undefined,
			limit: 2,
		});
		expect(second.items).toHaveLength(1);
		expect(second.nextCursor).toBeNull();
		expect(
			new Set(
				[...first.items, ...second.items].flatMap((item) => item.draft.to),
			),
		).toEqual(
			new Set(["one@example.test", "two@example.test", "three@example.test"]),
		);
		await expect(
			jobs.bulkItems(ownerId, { bulkId: result.bulkId, limit: 2 }),
		).rejects.toThrow("not found");
		await expect(
			jobs.bulkItems(actorId, {
				bulkId: result.bulkId,
				cursor: "foreign-cursor",
				limit: 2,
			}),
		).rejects.toThrow("cursor");
	});

	it("does not resend after the worker process dies during provider submission", async () => {
		const { input } = await fixture();
		const job = await jobs.schedule(actorId, input);
		const directory = mkdtempSync(join(tmpdir(), "mail-queue-restart-"));
		const marker = join(directory, "provider-started.txt");
		const worker = join(
			import.meta.dir,
			"fixtures/mail-queue-restart-worker.ts",
		);
		const now = new Date(Date.now() + 180_000).toISOString();
		const child = spawn(process.execPath, [worker, "interrupt", marker, now], {
			env: {
				...process.env,
				MAIL_AUTO_SYNC_ENABLED: "false",
				AGENT_BACKGROUND_TASKS_ENABLED: "false",
			},
			windowsHide: true,
			stdio: "pipe",
		});
		let output = "";
		child.stderr.on("data", (data) => {
			output += String(data);
		});
		const ended = boundedChildExit(child, "Interrupted queue fixture");
		try {
			for (
				let attempt = 0;
				attempt < 100 && !existsSync(marker) && child.exitCode === null;
				attempt++
			)
				await Bun.sleep(50);
			if (!existsSync(marker))
				throw new Error(`Restart fixture did not reach submission: ${output}`);
			expect(
				(
					await db.emailDraft.findUniqueOrThrow({
						where: { id: job.draftId },
						select: { currentAttempt: { select: { outcome: true } } },
					})
				).currentAttempt?.outcome,
			).toBe("SUBMITTING");
			child.kill("SIGKILL");
			await ended;
			await db.mailSendJob.update({
				where: { id: job.id },
				data: { leaseUntil: new Date(0) },
			});
			const recovery = spawn(
				process.execPath,
				[worker, "recover", marker, now],
				{
					env: {
						...process.env,
						MAIL_AUTO_SYNC_ENABLED: "false",
						AGENT_BACKGROUND_TASKS_ENABLED: "false",
					},
					windowsHide: true,
					stdio: "pipe",
				},
			);
			let recoveryOutput = "";
			recovery.stderr.on("data", (data) => {
				recoveryOutput += String(data);
			});
			const exit = await boundedChildExit(recovery, "Recovery queue fixture");
			if (exit !== 0)
				throw new Error(`Recovery worker failed: ${recoveryOutput}`);
			expect(
				(await jobs.list(actorId)).jobs.find((item) => item.id === job.id)
					?.status,
			).toBe("REVIEW");
			expect(readFileSync(marker, "utf8")).toBe(
				"synthetic-provider-submission-started",
			);
			expect(
				await db.emailSendAttempt.count({ where: { draftId: job.draftId } }),
			).toBe(1);
		} finally {
			if (child.exitCode === null) {
				child.kill("SIGKILL");
				await ended;
			}
			if (existsSync(marker)) unlinkSync(marker);
			rmdirSync(directory);
		}
	}, 40_000);

	it("adds the actual tracking pixel to the frozen send snapshot", async () => {
		const { input } = await fixture({ rich: true, tracked: true });
		await jobs.schedule(actorId, input);
		await jobs.runDue(new Date(Date.now() + 180_000));
		const record = await db.mailTracking.findFirstOrThrow({
			where: { userId: actorId },
			orderBy: { createdAt: "desc" },
		});
		expect(smtpCalls[0]?.html).toContain(
			`/api/mail-tracking/open/${record.token}.gif`,
		);
		await Promise.all([
			tracking.opened(record.token, "fixture-client"),
			tracking.opened(record.token, "fixture-client"),
		]);
		const view = await tracking.detail(actorId, record.id);
		expect(view.openCount).toBe(1);
		expect(view.events).toHaveLength(1);
		await expect(tracking.detail(ownerId, record.id)).rejects.toThrow(
			"not found",
		);
		expect(JSON.stringify(await tracking.list(actorId))).not.toContain(
			record.token,
		);
	});

	it("does not create tracking records when the optional public origin is absent", async () => {
		delete process.env.MAIL_TRACKING_PUBLIC_URL;
		const { draft, input } = await fixture({ rich: true, tracked: true });
		await jobs.schedule(actorId, input);
		await jobs.runDue(new Date(Date.now() + 180_000));
		expect(
			await db.mailTracking.count({
				where: { attempt: { draftId: draft.id } },
			}),
		).toBe(0);
		expect(smtpCalls).toHaveLength(1);
	});
	it("rejects disabled queue entrypoints and preserves cancellation without executing jobs", async () => {
		const { input } = await fixture();
		const job = await jobs.schedule(actorId, input);
		process.env.MAIL_SEND_QUEUE_ENABLED = "false";
		await expect(jobs.schedule(actorId, input)).rejects.toThrow(
			"queue is disabled",
		);
		await expect(
			jobs.bulkSend(actorId, {
				...input,
				recipients: [
					{ email: "one@example.test", name: "One", company: "Acme" },
				],
				intervalSeconds: 30,
				stopOnError: true,
			}),
		).rejects.toThrow("queue is disabled");
		expect(await jobs.runDue(new Date(Date.now() + 180_000))).toBe(0);
		expect(smtpCalls).toHaveLength(0);
		expect(
			(await jobs.list(actorId)).jobs.find((item) => item.id === job.id)
				?.status,
		).toBe("PENDING");
		await jobs.cancel(actorId, job.id, job.version);
		expect(
			(await jobs.list(actorId)).jobs.find((item) => item.id === job.id)
				?.status,
		).toBe("CANCELED");
	});
	it("keeps cancellation and pausing available through request contexts after a read-only role downgrade", async () => {
		const { input } = await fixture();
		const scheduled = await jobs.schedule(actorId, input);
		const another = await fixture();
		const bulk = await jobs.bulkSend(actorId, {
			...another.input,
			recipients: [{ email: "one@example.test", name: "One", company: "Acme" }],
			intervalSeconds: 30,
			stopOnError: true,
		});
		const originalRole = await db.accessRole.findUniqueOrThrow({
			where: { id: roleId },
			select: { grants: true, version: true },
		});
		await db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: [{ resource: "mail", action: "read", scope: "own" }],
				version: { increment: 1 },
			},
		});
		async function throughContext<T>(
			path: string,
			operation: () => Promise<T>,
		) {
			const context = await access.requestContext(actorId, path, true);
			if (!context) throw new Error("Enabled permission context required");
			return withAccess(context, operation);
		}
		try {
			await throughContext("mailAutomation.cancelSchedule", () =>
				jobs.cancel(actorId, scheduled.id, scheduled.version),
			);
			expect(
				(
					await db.mailSendJob.findUniqueOrThrow({
						where: { id: scheduled.id },
					})
				).status,
			).toBe("CANCELED");
			await throughContext("mailAutomation.bulkAction", () =>
				jobs.bulkAction(actorId, bulk.bulkId, 0, "pause"),
			);
			const paused = await db.mailBulkJob.findUniqueOrThrow({
				where: { id: bulk.bulkId },
			});
			expect(paused.status).toBe("PAUSED");
			await expect(
				throughContext("mailAutomation.bulkAction", () =>
					jobs.bulkAction(actorId, bulk.bulkId, paused.version, "resume"),
				),
			).rejects.toBeInstanceOf(ForbiddenException);
			expect(
				(await db.mailBulkJob.findUniqueOrThrow({ where: { id: bulk.bulkId } }))
					.version,
			).toBe(paused.version);
			await throughContext("mailAutomation.bulkAction", () =>
				jobs.bulkAction(actorId, bulk.bulkId, paused.version, "cancel"),
			);
			expect(
				(await db.mailBulkJob.findUniqueOrThrow({ where: { id: bulk.bulkId } }))
					.status,
			).toBe("CANCELED");
			expect(
				await db.mailSendJob.count({
					where: { bulkId: bulk.bulkId, status: "PENDING" },
				}),
			).toBe(0);
			expect(smtpCalls).toHaveLength(0);
		} finally {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: originalRole.grants as Prisma.InputJsonValue,
					version: originalRole.version,
				},
			});
		}
	});
	it("redacts delegated jobs and bulk items and hides tracking after source read access is withdrawn", async () => {
		const { draft, input } = await forwarded();
		const bulk = await jobs.bulkSend(actorId, {
			...input,
			recipients: [
				{ email: "one@example.test", name: "One", company: "Acme" },
				{ email: "two@example.test", name: "Two", company: "Beta" },
			],
			intervalSeconds: 30,
			stopOnError: true,
		});
		const first = (
			await jobs.bulkItems(actorId, { bulkId: bulk.bulkId, limit: 2 })
		).items[0];
		if (!first) throw new Error("Missing bulk item");
		const attempt = await db.emailSendAttempt.create({
			data: {
				id: randomUUID(),
				userId: actorId,
				draftId: first.draftId,
				senderAccountId: accountId,
				messageId: `${run}-${randomUUID()}@crm.local`,
				fromEmail: sender,
				outcome: "ACCEPTED",
				snapshot: {
					senderOwnerId: ownerId,
					senderAccountId: accountId,
					originMessageId: draft.originMessageId,
					composeMode: "FORWARD",
					subject: "Secret delegated subject",
					threadId: null,
					inReplyTo: null,
					references: null,
				},
				tracking: {
					create: {
						userId: actorId,
						token: randomUUID().replaceAll("-", "") + "a".repeat(16),
						recipients: [{ email: "one@example.test", name: "One" }],
					},
				},
			},
			include: { tracking: true },
		});
		if (!attempt.tracking) throw new Error("Missing tracking fixture");
		expect(
			(await tracking.list(actorId)).find(
				(item) => item.id === attempt.tracking?.id,
			)?.recipients,
		).toEqual(["one@example.test"]);
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canRead: false, version: { increment: 1 } },
		});
		const listed = await jobs.list(actorId);
		expect(
			listed.bulk.find((item) => item.id === bulk.bulkId)?.contentHidden,
		).toBe(true);
		expect(listed.bulk.find((item) => item.id === bulk.bulkId)?.subject).toBe(
			"",
		);
		const hidden = (
			await jobs.bulkItems(actorId, { bulkId: bulk.bulkId, limit: 2 })
		).items;
		expect(
			hidden.every(
				(item) =>
					item.contentHidden &&
					item.expectedSender === "" &&
					item.draft.subject === "" &&
					item.draft.to.length === 0 &&
					item.canCancel,
			),
		).toBe(true);
		expect(JSON.stringify(listed)).not.toContain("Secret delegated");
		expect(JSON.stringify(listed)).not.toContain("one@example.test");
		expect(
			(await tracking.list(actorId)).some(
				(item) => item.id === attempt.tracking?.id,
			),
		).toBe(false);
		await expect(
			tracking.detail(actorId, attempt.tracking.id),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(drafts.get(first.draftId, actorId)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await jobs.cancel(actorId, first.id, first.version);
		expect(
			(await jobs.list(actorId)).jobs.find((item) => item.id === first.id)
				?.status,
		).toBe("CANCELED");
	});
	it("keeps personal historical drafts and jobs readable when the owned sending account is disabled", async () => {
		const { draft, input } = await fixture();
		await jobs.schedule(actorId, input);
		await db.mailboxAccount.update({
			where: { id: accountId },
			data: { enabled: false },
		});
		expect((await drafts.get(draft.id, actorId)).subject).toBe(draft.subject);
		const job = (await jobs.list(actorId)).jobs[0];
		expect(job?.contentHidden).toBe(false);
		expect(job?.draft.subject).toBe(draft.subject);
	});
	it("rechecks copied attachment download access before scheduling, bulk freezing and immediate submission", async () => {
		const { draft, input, original } = await forwarded(true);
		expect(
			(
				await db.emailDraftAttachment.findFirstOrThrow({
					where: { draftId: draft.id },
				})
			).sourceMessageId,
		).toBe(original.id);
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canDownload: false, version: { increment: 1 } },
		});
		await expect(jobs.schedule(actorId, input)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(
			jobs.bulkSend(actorId, {
				...input,
				recipients: [
					{ email: "one@example.test", name: "One", company: "Acme" },
				],
				intervalSeconds: 30,
				stopOnError: true,
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			actor(() =>
				drafts.send(
					draft.id,
					actorId,
					input.contentVersion,
					input.attachmentIds,
					sender,
				),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(smtpCalls).toHaveLength(0);
		expect(await db.mailSendJob.count({ where: { userId: actorId } })).toBe(0);
		await db.emailDraftAttachment.updateMany({
			where: { draftId: draft.id },
			data: { content: Buffer.from("uploaded-own"), sourceMessageId: null },
		});
		const uploaded = await db.emailDraft.findUniqueOrThrow({
			where: { id: draft.id },
			select: DRAFT_SELECT,
		});
		const queued = await jobs.schedule(actorId, {
			...input,
			contentVersion: contentVersion(uploaded),
		});
		expect(queued.status).toBe("PENDING");
	});
	it("rechecks copied inline image download access while keeping new uploads available without download permission", async () => {
		const original = await delegatedOriginal();
		const png = Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
			"base64",
		);
		await db.emailMessage.update({
			where: { id: original.id },
			data: {
				bodyHtml: '<p>Original image</p><img src="cid:original-logo">',
				attachments: {
					create: {
						filename: "original-logo.png",
						mimeType: "image/png",
						size: png.length,
						content: png,
						contentId: "original-logo",
					},
				},
			},
		});
		const composer = new MailComposeService(
			guarded,
			drafts,
			new MailLibraryService(guarded),
		);
		const started = await actor(() =>
			composer.start(
				{
					mode: "REPLY",
					messageId: original.id,
					mailboxAccountId: accountId,
					omitAttachmentIds: [],
				},
				actorId,
			),
		);
		const copied = await db.emailDraftAttachment.findFirstOrThrow({
			where: { draftId: started.draft.id, sourceMessageId: original.id },
		});
		const assetId = copied.contentId?.split("@")[0];
		if (!assetId) throw new Error("Missing copied inline asset.");
		expect(
			Buffer.from(
				(
					await actor(
						() => drafts.inlineAsset(started.draft.id, assetId, actorId),
						false,
					)
				).content,
			),
		).toEqual(png);
		await db.mailboxAccountGrant.update({
			where: {
				mailboxAccountId_recipientId: {
					mailboxAccountId: accountId,
					recipientId: actorId,
				},
			},
			data: { canDownload: false, version: { increment: 1 } },
		});
		expect(
			(await actor(() => drafts.get(started.draft.id, actorId), false)).id,
		).toBe(started.draft.id);
		await expect(
			actor(
				() => drafts.inlineAsset(started.draft.id, assetId, actorId),
				false,
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		await db.emailDraftAttachment.update({
			where: { id: copied.id },
			data: { sourceMessageId: null },
		});
		await expect(
			actor(
				() => drafts.inlineAsset(started.draft.id, assetId, actorId),
				false,
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		const originalRole = await db.accessRole.findUniqueOrThrow({
			where: { id: roleId },
			select: { grants: true, version: true },
		});
		await db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: RESOURCE_ACTIONS.mail
					.filter((action) => action !== "download")
					.map((action) => ({ resource: "mail", action, scope: "own" })),
				version: { increment: 1 },
			},
		});
		try {
			const uploaded = await actor(() =>
				drafts.addAttachment(
					{
						draftId: started.draft.id,
						filename: "my-upload.png",
						mimeType: "image/png",
						contentBase64: png.toString("base64"),
						inline: true,
					},
					actorId,
				),
			);
			const uploadedAssetId = uploaded.contentId?.split("@")[0];
			if (!uploadedAssetId) throw new Error("Missing uploaded inline asset.");
			expect(
				Buffer.from(
					(
						await actor(
							() =>
								drafts.inlineAsset(started.draft.id, uploadedAssetId, actorId),
							false,
						)
					).content,
				),
			).toEqual(png);
			await expect(
				actor(
					() => drafts.inlineAsset(started.draft.id, assetId, actorId),
					false,
				),
			).rejects.toBeInstanceOf(ForbiddenException);
			expect(smtpCalls).toHaveLength(0);
		} finally {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: originalRole.grants as Prisma.InputJsonValue,
					version: originalRole.version,
				},
			});
		}
	});
	it("clones inline asset identities for each personalized recipient and sends matching HTML and CID attachments", async () => {
		const { draft, input } = await fixture({ rich: true });
		const png = Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
			"base64",
		);
		const file = await db.emailDraftAttachment.create({
			data: {
				draftId: draft.id,
				filename: "logo.png",
				mimeType: "image/png",
				content: png,
				size: png.length,
				contentId: "image-original@crm.local",
			},
		});
		const document = plainMailDocument("Hello {{name}}");
		document.content[0]?.content?.push({
			type: "image",
			attrs: { assetId: "image-original", alt: "Logo" },
		});
		document.content.push({
			type: "signature",
			attrs: { key: "fixture-signature" },
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "text", text: "Frozen signature {{name}}" },
						{
							type: "image",
							attrs: { assetId: "image-original", alt: "Signature logo" },
						},
					],
				},
			],
		});
		const rendered = renderMailDocument(document, [
			{
				id: "image-original",
				cid: "image-original@crm.local",
				mimeType: "image/png",
			},
		]);
		const updated = await db.emailDraft.update({
			where: { id: draft.id },
			data: {
				editorDocument: document as unknown as Prisma.InputJsonValue,
				body: rendered.text,
				bodyHtml: rendered.html,
			},
			select: DRAFT_SELECT,
		});
		const result = await jobs.bulkSend(actorId, {
			...input,
			contentVersion: contentVersion(updated),
			attachmentIds: [file.id],
			recipients: [
				{ email: "one@example.test", name: "One", company: "Acme" },
				{ email: "two@example.test", name: "Two", company: "Beta" },
			],
			intervalSeconds: 30,
			stopOnError: true,
		});
		const items = await db.mailSendJob.findMany({
			where: { bulkId: result.bulkId },
			include: { draft: { include: { attachments: true } } },
		});
		expect(
			new Set(items.map((item) => item.draft.attachments[0]?.contentId)).size,
		).toBe(2);
		for (const item of items) {
			const attachment = item.draft.attachments[0];
			expect(item.draft.bodyHtml).toContain(`cid:${attachment?.contentId}`);
			expect(item.draft.bodyHtml).not.toContain("cid:image-original@crm.local");
			expect(item.draft.body).toContain("Frozen signature {{name}}");
		}
		const now = new Date(Date.now() + 180_000);
		await jobs.runDue(now);
		await jobs.runDue(new Date(now.getTime() + 31_000));
		expect(smtpCalls).toHaveLength(2);
		for (const call of smtpCalls) {
			expect(call.attachments).toHaveLength(1);
			expect(call.html).toContain(`cid:${call.attachments?.[0]?.cid}`);
			expect(call.attachments?.[0]?.content).toEqual(png);
		}
	});
	it("prevents completed or empty bulk tasks from restarting and finishes the last running send after a pause", async () => {
		const { input } = await fixture();
		const bulk = await jobs.bulkSend(actorId, {
			...input,
			recipients: [{ email: "one@example.test", name: "One", company: "Acme" }],
			intervalSeconds: 30,
			stopOnError: true,
		});
		onSubmission = async () => {
			const current = await db.mailBulkJob.findUniqueOrThrow({
				where: { id: bulk.bulkId },
			});
			await jobs.bulkAction(actorId, bulk.bulkId, current.version, "pause");
		};
		await jobs.runDue(new Date(Date.now() + 180_000));
		const complete = await db.mailBulkJob.findUniqueOrThrow({
			where: { id: bulk.bulkId },
		});
		expect(complete.status).toBe("COMPLETE");
		await expect(
			jobs.bulkAction(actorId, bulk.bulkId, complete.version, "pause"),
		).rejects.toThrow("active");
		const paused = await db.mailBulkJob.update({
			where: { id: bulk.bulkId },
			data: { status: "PAUSED", version: { increment: 1 } },
		});
		await expect(
			jobs.bulkAction(actorId, bulk.bulkId, paused.version, "resume"),
		).rejects.toThrow("no pending");
		expect(
			(await db.mailBulkJob.findUniqueOrThrow({ where: { id: bulk.bulkId } }))
				.status,
		).toBe("PAUSED");
	});
	it("reconciles reviewed outcomes without resending or accepting a different current attempt", async () => {
		const { input } = await fixture();
		const bulk = await jobs.bulkSend(actorId, {
			...input,
			recipients: [
				{ email: "one@example.test", name: "One", company: "Acme" },
				{ email: "two@example.test", name: "Two", company: "Beta" },
				{ email: "three@example.test", name: "Three", company: "Gamma" },
				{ email: "four@example.test", name: "Four", company: "Delta" },
			],
			intervalSeconds: 30,
			stopOnError: true,
		});
		const items = await db.mailSendJob.findMany({
			where: { bulkId: bulk.bulkId },
			orderBy: { id: "asc" },
		});
		const outcomes = ["ACCEPTED", "RELEASED", "PARTIAL", "ACCEPTED"] as const;
		for (const [index, item] of items.entries()) {
			const outcome = outcomes[index];
			if (!outcome) throw new Error("Missing outcome fixture");
			const attempt = await db.emailSendAttempt.create({
				data: {
					id: randomUUID(),
					userId: actorId,
					draftId: item.draftId,
					messageId: `${run}-${randomUUID()}@crm.local`,
					snapshot: {},
					outcome,
					startedAt: new Date(item.createdAt.getTime() + 1000),
					resolvedAt: outcome === "PARTIAL" ? new Date() : null,
				},
			});
			await db.emailDraft.update({
				where: { id: item.draftId },
				data: { currentAttemptId: attempt.id },
			});
			await db.mailSendJob.update({
				where: { id: item.id },
				data: {
					status: "REVIEW",
					attemptId: index === 3 ? randomUUID() : attempt.id,
				},
			});
		}
		await db.mailBulkJob.update({
			where: { id: bulk.bulkId },
			data: { status: "PAUSED" },
		});
		const view = await jobs.list(actorId);
		expect(
			items.map((item) => view.jobs.find((job) => job.id === item.id)?.status),
		).toEqual(["SENT", "CANCELED", "FAILED", "REVIEW"]);
		expect(
			view.jobs.find((job) => job.id === items[2]?.id)?.lastError,
		).toContain("will not resend");
		expect(view.bulk.find((job) => job.id === bulk.bulkId)?.status).toBe(
			"PAUSED",
		);
		expect(await jobs.runDue(new Date(Date.now() + 180_000))).toBe(0);
		expect(smtpCalls).toHaveLength(0);
		const mismatched = items[3];
		if (!mismatched) throw new Error("Missing mismatched fixture");
		const current = await db.emailDraft.findUniqueOrThrow({
			where: { id: mismatched.draftId },
			select: { currentAttemptId: true },
		});
		await db.mailSendJob.update({
			where: { id: mismatched.id },
			data: { attemptId: current.currentAttemptId },
		});
		expect(
			(await jobs.list(actorId)).bulk.find((job) => job.id === bulk.bulkId)
				?.status,
		).toBe("COMPLETE");
	});
});
