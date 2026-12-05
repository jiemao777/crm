import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	finalizeMeetingInvite,
	meetingDraftMimeType,
	meetingInviteMimeType,
	removeMeetingParticipants,
} from "@crm/db/mail-meeting-invite";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import type { ConversationService } from "../google/conversation.service";
import {
	assertMailDraftSourceReadable,
	mailDraftSourceReadCache,
} from "../google/mail-draft-access";
import { assertMailDraftAttachmentSources } from "../google/mail-draft-attachment-access";
import { normaliseMessageId } from "../google/mime";
import {
	assertMailboxAccount,
	resolveMailboxAlias,
} from "../mail-accounts/mail-account-access";
import { prepareAttemptTracking } from "../mail-automation/mail-tracking";
import { MailSubmissionError } from "../zoho/mail-submission";
import type { ZohoMailSendResult } from "../zoho/zoho-smtp.service";
import { stripOwnMailTrackingPixels } from "./mail-tracking-content";
import { bindWebsiteInquiryReply } from "./website-inquiry-delivery";

const address = z.object({
	email: z.string().email(),
	name: z.string().nullable().default(null),
});

import { CustomerMailReplyTaskCompletionService } from "../companies/customer-mail-reply-task-completion.service";
import { mailReceiptWorkEvent } from "../mail-work/mail-work-events";

const snapshotSchema = z.object({
	automaticReply: z.boolean().default(false),
	websiteInquiryEmail: z.string().optional(),
	senderOwnerId: z.string().nullable().default(null),
	senderAccountId: z.string().nullable().default(null),
	senderAliasId: z.string().nullable().default(null),
	actualFrom: z.string().nullable().default(null),
	fromName: z.string().nullable().default(null),
	trackingRequested: z.boolean().default(false),
	readReceiptRequested: z.boolean().default(false),
	urgent: z.boolean().default(false),
	markPending: z.boolean().default(false),
	privateNote: z.string().nullable().default(null),
	to: z.array(address),
	cc: z.array(address),
	bcc: z.array(address),
	subject: z.string(),
	body: z.string(),
	bodyHtml: z.string().nullable().default(null),
	editorDocument: z.record(z.string(), z.json()).nullable().optional(),
	composeMode: z.enum(["NEW", "REPLY", "FORWARD"]).default("NEW"),
	originMessageId: z.string().nullable().default(null),
	contentVersion: z.string().default("legacy"),
	threadId: z.string().nullable(),
	inReplyTo: z.string().nullable(),
	references: z.string().nullable(),
});
export type DeliverySnapshot = z.infer<typeof snapshotSchema>;
export { snapshotSchema as mailDeliverySnapshotSchema };
export type ClaimDraft = {
	senderOwnerId?: string | null;
	senderAccountId?: string | null;
	senderAliasId?: string | null;
	trackingRequested?: boolean;
	readReceiptRequested?: boolean;
	urgent?: boolean;
	markPending?: boolean;
	privateNote?: string | null;
	id: string;
	userId: string;
	contentVersion: string;
	to: Prisma.JsonValue;
	cc: Prisma.JsonValue;
	bcc: Prisma.JsonValue;
	subject: string;
	body: string;
	bodyHtml?: string | null;
	editorDocument?: Prisma.JsonValue | null;
	composeMode?: string;
	originMessageId?: string | null;
	threadId: string | null;
	inReplyTo: string | null;
	references: string | null;
	attachments: {
		filename: string;
		mimeType: string | null;
		size: number;
		content: Uint8Array;
		contentId?: string | null;
		sourceMessageId?: string | null;
	}[];
};

function meetingAttachmentText(attachment: ClaimDraft["attachments"][number]) {
	if (
		attachment.sourceMessageId ||
		attachment.contentId ||
		attachment.mimeType?.split(";", 1)[0]?.trim().toLowerCase() !==
			"text/calendar"
	)
		return null;
	return new TextDecoder().decode(attachment.content);
}
export type RecoveryAction = {
	attemptId: string;
	version: number;
	action:
		| "check"
		| "archive"
		| "confirm-sent"
		| "release"
		| "retry-rejected"
		| "resolve-partial";
	acknowledgment?:
		| "VERIFIED_ALL_RECIPIENTS"
		| "VERIFIED_AND_ACCEPT_DUPLICATE_RISK"
		| "HANDLED_PARTIAL_RECIPIENTS";
};
const STALE_AFTER = 10 * 60 * 1000;

function presentAttempt(
	a: Prisma.EmailSendAttemptGetPayload<object>,
	readable = true,
) {
	const snapshot = snapshotSchema.parse(a.snapshot);
	return {
		id: a.id,
		automaticReply: snapshot.automaticReply,
		draftId: a.draftId,
		messageId: a.messageId,
		fromEmail: readable ? a.fromEmail : null,
		subject: readable ? snapshot.subject : "",
		to: readable ? snapshot.to : [],
		cc: readable ? snapshot.cc : [],
		bcc: readable ? snapshot.bcc : [],
		contentHidden: !readable,
		outcome: a.outcome,
		version: a.version,
		error: readable ? a.error : null,
		resolution: a.resolution,
		accepted: readable ? a.accepted : [],
		rejected: readable ? a.rejected : [],
		startedAt: a.startedAt.toISOString(),
		evidenceMessageId: a.evidenceMessageId,
		archivedAt: a.archivedAt?.toISOString() ?? null,
		resolvedAt: a.resolvedAt?.toISOString() ?? null,
		canReview:
			a.outcome !== "SUBMITTING" ||
			Date.now() - a.startedAt.getTime() >= STALE_AFTER,
	};
}

export class MailDelivery {
	private readonly logger = new Logger(MailDelivery.name);
	private async processWorkReceipt(attemptId: string) {
		try {
			await new CustomerMailReplyTaskCompletionService(this.db).complete(
				attemptId,
			);
		} catch {
			this.logger.warn({
				operation: "customer.mail_reply.receipt",
				result: "deferred",
			});
		}
		try {
			await mailReceiptWorkEvent(this.db, attemptId);
		} catch {
			this.logger.warn({ operation: "mail.work_receipt", result: "deferred" });
		}
	}
	constructor(
		private readonly db: Db,
		private readonly conversations: Pick<ConversationService, "recordOutbound">,
	) {}

	async claim(
		tx: Prisma.TransactionClient,
		draft: ClaimDraft,
		expectedSender?: string,
	) {
		const legacyCandidate = draft.senderAccountId
			? null
			: await tx.zohoMailbox.findUnique({
					where: { userId: draft.senderOwnerId ?? draft.userId },
					select: { id: true, email: true, host: true },
				});
		const linked = legacyCandidate
			? await tx.mailboxAccount.findUnique({
					where: { legacyZohoMailboxId: legacyCandidate.id },
					select: { id: true },
				})
			: null;
		if (
			legacyCandidate &&
			!linked &&
			(await tx.zohoMailbox.count({
				where: { id: legacyCandidate.id, account: { isNot: null } },
			}))
		)
			throw new ConflictException(
				"Refresh and select an authorized mailbox account before sending.",
			);
		const selectedAccountId = draft.senderAccountId ?? linked?.id;
		const account = selectedAccountId
			? await assertMailboxAccount(tx, draft.userId, selectedAccountId, "send")
			: null;
		const alias = account
			? await resolveMailboxAlias(tx, account, draft.senderAliasId)
			: null;
		const legacy = account ? null : legacyCandidate;
		const mailbox = account
			? {
					id: account.id,
					email: account.email,
					host: account.smtpHost,
					port: account.smtpPort,
					secure: account.smtpSecure,
					version: account.version,
					fromEmail: alias?.email ?? account.email,
					aliasId: alias?.aliasId ?? null,
					aliasVersion: alias?.aliasVersion ?? null,
				}
			: legacy;
		const actualFrom = alias?.email ?? account?.email ?? legacy?.email;
		if (
			expectedSender !== undefined &&
			actualFrom?.toLowerCase() !== expectedSender.toLowerCase()
		)
			throw new ConflictException(
				"The sending mailbox changed. Refresh and review the actual sender before sending.",
			);
		const id = randomUUID();
		const messageId = `crm-${id}@crm.local`;
		const prepared = prepareAttemptTracking({
			userId: draft.userId,
			trackingRequested: draft.trackingRequested,
			bodyHtml: draft.bodyHtml,
			recipients: [
				...snapshotSchema.parse(draft).to,
				...snapshotSchema.parse(draft).cc,
				...snapshotSchema.parse(draft).bcc,
			],
		});
		const snapshot = snapshotSchema.parse({
			...draft,
			senderAccountId: account?.id ?? draft.senderAccountId ?? null,
			bodyHtml: prepared.bodyHtml,
			actualFrom: actualFrom ?? null,
			fromName: alias?.displayName ?? null,
			senderOwnerId: account?.userId ?? draft.senderOwnerId ?? null,
		});
		await bindWebsiteInquiryReply(tx, snapshot, draft.userId);
		const attachments = draft.attachments.map((attachment) => {
			if (attachment.size !== attachment.content.byteLength)
				throw new MailSubmissionError("rejected", {
					reason: "ATTACHMENT_INCOMPLETE",
				});
			const meeting = meetingAttachmentText(attachment);
			if (!meeting || removeMeetingParticipants(meeting) === null)
				return attachment;
			const invite = finalizeMeetingInvite(
				meeting,
				{
					organizer: actualFrom ?? "",
					visibleRecipients: [...snapshot.to, ...snapshot.cc].map(
						(address) => address.email,
					),
					blindRecipients: snapshot.bcc.map((address) => address.email),
				},
				new Date(),
			);
			if (!invite)
				throw new ConflictException(
					"A meeting invitation requires a sender and at least one attendee in To or Cc.",
				);
			const content = new TextEncoder().encode(invite);
			return {
				...attachment,
				content,
				size: content.byteLength,
				mimeType: meetingInviteMimeType,
			};
		});
		const created = await tx.emailSendAttempt.create({
			data: {
				id,
				userId: draft.userId,
				draftId: draft.id,
				messageId,
				fromEmail: actualFrom,
				senderAccountId: account?.id,
				senderAliasId: alias?.aliasId,
				mailboxId: mailbox?.id,
				mailboxHost: mailbox?.host,
				snapshot,
				...(prepared.tracking
					? { tracking: { create: prepared.tracking } }
					: {}),
				attachments: {
					create: attachments.map((a) => ({
						filename: a.filename,
						mimeType: a.mimeType,
						size: a.size,
						content: new Uint8Array(a.content),
						contentId: a.contentId ?? null,
						sourceMessageId: a.sourceMessageId ?? null,
					})),
				},
			},
		});
		await tx.emailDraft.update({
			where: { id: draft.id },
			data: { currentAttemptId: id, sentMessageId: messageId },
		});
		return {
			id,
			messageId,
			mailbox,
			snapshot,
			attachments,
			startedAt: created.startedAt,
		};
	}

	async settle(
		attemptId: string,
		result: ZohoMailSendResult | MailSubmissionError,
	) {
		const failed = result instanceof MailSubmissionError;
		const outcome = failed
			? (
					{
						rejected: "REJECTED",
						partial: "PARTIAL",
						uncertain: "UNKNOWN",
					} as const
				)[result.outcome]
			: "ACCEPTED";
		for (let retry = 0; retry < 8; retry++) {
			const attempt = await this.db.emailSendAttempt.findUniqueOrThrow({
				where: { id: attemptId },
			});
			if (
				failed &&
				result.outcome !== "partial" &&
				(attempt.outcome === "ACCEPTED" || attempt.outcome === "PARTIAL")
			)
				return;
			const written = await this.db.emailSendAttempt.updateMany({
				where: { id: attempt.id, version: attempt.version },
				data: {
					outcome,
					finishedAt: new Date(),
					error: failed ? result.message : null,
					version: { increment: 1 },
					accepted: result.accepted ?? [],
					rejected: result.rejected ?? [],
					...(outcome === "ACCEPTED" || outcome === "PARTIAL"
						? { resolvedAt: null }
						: {}),
					...(!failed ? { fromEmail: result.from } : {}),
				},
			});
			if (!written.count) continue;
			await this.db.emailDraft.updateMany({
				where: {
					id: attempt.draftId ?? "",
					currentAttemptId: attempt.id,
					status: "SENDING",
					currentAttempt: { outcome },
				},
				data: {
					status:
						outcome === "ACCEPTED"
							? "SENT"
							: outcome === "REJECTED"
								? "FAILED"
								: "SENDING",
					lastError: failed ? result.message : null,
					...(!failed
						? { sentAt: attempt.startedAt, sentFrom: result.from }
						: {}),
				},
			});
			await this.processWorkReceipt(attemptId);
			return;
		}
		throw new ConflictException(
			"Submission recovery is changing. Keep the draft locked and review the result.",
		);
	}

	async archive(attemptId: string, userId: string, expectedVersion?: number) {
		const result = await this.archiveLocal(attemptId, userId, expectedVersion);
		await this.processWorkReceipt(attemptId);
		return result;
	}
	private async archiveLocal(
		attemptId: string,
		userId: string,
		expectedVersion?: number,
	) {
		await requireWorkspaceRole(this.db, userId);
		return this.db.$transaction(
			async (tx) => {
				await tx.accessPolicy.createMany({
					data: [{ id: WORKSPACE_ID }],
					skipDuplicates: true,
				});
				await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
				await tx.$queryRaw`SELECT id FROM "emailSendAttempt" WHERE id = ${attemptId} AND "userId" = ${userId} FOR UPDATE`;
				const attempt = await tx.emailSendAttempt.findFirst({
					where: { id: attemptId, userId },
					include: { attachments: true, tracking: { select: { token: true } } },
				});
				if (!attempt) throw new NotFoundException("Submission not found.");
				if (
					expectedVersion !== undefined &&
					attempt.version !== expectedVersion
				)
					throw new ConflictException(
						"The submission changed. Refresh before continuing.",
					);
				if (attempt.outcome !== "ACCEPTED" || !attempt.fromEmail)
					throw new ConflictException(
						"Verify the sending account and acceptance before recording this submission.",
					);
				if (attempt.archivedAt && attempt.archivedThreadId)
					return {
						messageId: attempt.messageId,
						threadId: attempt.archivedThreadId,
						status: "SENT" as const,
					};
				const snapshot = snapshotSchema.parse(attempt.snapshot);
				await assertMailDraftSourceReadable(tx, userId, snapshot);
				await assertMailDraftAttachmentSources(tx, userId, {
					...snapshot,
					attachments: attempt.attachments,
				});
				const ownThread = snapshot.threadId
					? await tx.emailThread.findFirst({
							where: {
								id: snapshot.threadId,
								messages: { some: ownMailMessages(userId) },
							},
							select: { id: true },
						})
					: null;
				try {
					const message = await this.conversations.recordOutbound(
						{
							...snapshot,
							bodyHtml: stripOwnMailTrackingPixels(
								snapshot.bodyHtml,
								attempt.tracking ? [attempt.tracking.token] : [],
							),
							threadId: ownThread?.id ?? null,
							to: snapshot.to.map((a) => ({ ...a, name: a.name ?? null })),
							cc: snapshot.cc.map((a) => ({ ...a, name: a.name ?? null })),
							bcc: snapshot.bcc.map((a) => ({ ...a, name: a.name ?? null })),
							messageId: attempt.messageId,
							fromEmail: attempt.fromEmail,
							fromName: null,
							mailboxAccountId: snapshot.senderAccountId,
							senderOwnerId: snapshot.senderOwnerId,
							sentAt: attempt.startedAt,
							attachments: attempt.attachments.map((a) => ({
								filename: a.filename,
								mimeType: a.mimeType,
								size: a.size,
								content: Buffer.from(a.content),
								contentId: a.contentId,
							})),
						},
						userId,
					);
					await tx.emailDraft.updateMany({
						where: {
							id: attempt.draftId ?? "",
							currentAttemptId: attempt.id,
							currentAttempt: { outcome: "ACCEPTED" },
						},
						data: {
							status: "SENT",
							sentFrom: attempt.fromEmail,
							sentAt: attempt.startedAt,
							lastError: null,
						},
					});
					if (snapshot.privateNote) {
						await tx.mailPersonalState.createMany({
							data: {
								userId,
								messageId: message.id,
								isRead: true,
								starred: false,
								privateNote: snapshot.privateNote,
							},
							skipDuplicates: true,
						});
						await tx.mailPersonalState.updateMany({
							where: { userId, messageId: message.id },
							data: { privateNote: snapshot.privateNote },
						});
					}
					const recorded = await tx.emailSendAttempt.updateMany({
						where: { id: attempt.id, outcome: "ACCEPTED" },
						data: {
							archivedAt: new Date(),
							archivedThreadId: message.threadId,
							version: { increment: 1 },
						},
					});
					if (!recorded.count)
						throw new ConflictException(
							"Submission result changed during recording.",
						);
					return {
						messageId: attempt.messageId,
						threadId: message.threadId,
						status: "SENT" as const,
					};
				} catch {
					throw new ConflictException(
						"This submission was marked accepted. Local recording is pending or the result changed; refresh recovery and do not resend.",
					);
				}
			},
			{ isolationLevel: "ReadCommitted", timeout: 30_000, maxWait: 10_000 },
		);
	}

	async list(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const rows = await this.db.emailSendAttempt.findMany({
			where: {
				userId,
				OR: [
					{ outcome: { in: ["SUBMITTING", "UNKNOWN"] }, resolvedAt: null },
					{ outcome: "PARTIAL", resolvedAt: null },
					{ outcome: "ACCEPTED", archivedAt: null },
					{ outcome: "REJECTED", currentDraft: { status: "SENDING" } },
				],
			},
			orderBy: [{ startedAt: "asc" }, { id: "asc" }],
			take: 50,
		});
		return this.presentRows(rows, userId);
	}

	async history(userId: string, cursor?: string, failedOnly = false) {
		await requireWorkspaceRole(this.db, userId);
		if (
			cursor &&
			!(await this.db.emailSendAttempt.findFirst({
				where: {
					id: cursor,
					userId,
					...(failedOnly ? { outcome: "REJECTED" as const } : {}),
				},
				select: { id: true },
			}))
		)
			throw new NotFoundException("Submission not found.");
		const rows = await this.db.emailSendAttempt.findMany({
			where: {
				userId,
				...(failedOnly ? { outcome: "REJECTED" as const } : {}),
			},
			orderBy: [{ startedAt: "desc" }, { id: "desc" }],
			take: 21,
			...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
		});
		return {
			items: await this.presentRows(rows.slice(0, 20), userId),
			nextCursor: rows.length > 20 ? rows[19]?.id : undefined,
		};
	}

	async detail(attemptId: string, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const row = await this.db.emailSendAttempt.findFirst({
			where: { id: attemptId, userId },
			include: {
				attachments: {
					select: { id: true, filename: true, mimeType: true, size: true },
				},
			},
		});
		if (!row) throw new NotFoundException("Submission not found.");
		await assertMailDraftSourceReadable(
			this.db,
			userId,
			snapshotSchema.parse(row.snapshot),
		);
		return {
			...presentAttempt(row),
			body: snapshotSchema.parse(row.snapshot).body,
			attachments: row.attachments,
		};
	}

	async attachment(attemptId: string, attachmentId: string, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "mail", "download");
		const row = await this.db.emailSendAttemptAttachment.findFirst({
			where: { id: attachmentId, attemptId, attempt: { userId } },
			include: { attempt: { select: { snapshot: true } } },
		});
		if (!row) throw new NotFoundException("Attachment not found.");
		const snapshot = snapshotSchema.parse(row.attempt.snapshot);
		await assertMailDraftSourceReadable(this.db, userId, snapshot);
		await assertMailDraftAttachmentSources(this.db, userId, {
			...snapshot,
			attachments: [row],
		});
		if (row.size !== row.content.byteLength)
			throw new ConflictException(
				"The snapshot attachment is incomplete. Check the provider original.",
			);
		return {
			filename: row.filename,
			mimeType: row.mimeType,
			content: Buffer.from(row.content),
			size: row.size,
		};
	}

	private async presentRows(
		rows: Prisma.EmailSendAttemptGetPayload<object>[],
		userId: string,
	) {
		const items = [];
		const readable = mailDraftSourceReadCache(this.db, userId);
		for (const row of rows) {
			const snapshot = snapshotSchema.parse(row.snapshot);
			const canRead = await readable(snapshot);
			const receiptContext =
				canRead && snapshot.readReceiptRequested
					? await new AccessService(this.db).requestContext(
							userId,
							"google.sendHistory",
							false,
						)
					: null;
			const readReceipts =
				canRead && snapshot.readReceiptRequested
					? await this.db.mailReadReceipt.findMany({
							where: {
								attemptId: row.id,
								userId,
								message: { is: ownMailMessages(userId) },
								...(receiptContext?.scopes.MailReadReceipt
									? { AND: [receiptContext.scopes.MailReadReceipt] }
									: {}),
							},
							select: {
								id: true,
								finalRecipient: true,
								disposition: true,
								modifiers: true,
								reportedAt: true,
							},
							orderBy: [{ reportedAt: "desc" }, { id: "desc" }],
							take: 50,
						})
					: [];
			items.push({ ...presentAttempt(row, canRead), readReceipts });
		}
		return items;
	}

	async recover(input: RecoveryAction, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		if (input.action === "archive") {
			return this.archive(input.attemptId, userId, input.version);
		}
		const state = await this.db.$transaction(
			async (tx) => {
				if (input.action === "retry-rejected") {
					await tx.accessPolicy.createMany({
						data: [{ id: WORKSPACE_ID }],
						skipDuplicates: true,
					});
					await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
				}
				const first = await tx.emailSendAttempt.findFirst({
					where: { id: input.attemptId, userId },
				});
				if (!first) throw new NotFoundException("Submission not found.");
				const lock = await tx.emailSendAttempt.updateMany({
					where: { id: first.id, userId, version: input.version },
					data: { version: { increment: 1 } },
				});
				if (!lock.count)
					throw new ConflictException(
						"The submission changed. Refresh before continuing.",
					);
				if (first.draftId)
					await tx.emailDraft.updateMany({
						where: { id: first.draftId, userId },
						data: { updatedAt: new Date() },
					});
				const attempt = await tx.emailSendAttempt.findUniqueOrThrow({
					where: { id: first.id },
				});
				if (
					!["SUBMITTING", "UNKNOWN", "PARTIAL", "REJECTED"].includes(
						attempt.outcome,
					)
				)
					throw new ConflictException(
						"This submission no longer needs a decision.",
					);
				const active =
					attempt.outcome === "SUBMITTING" &&
					Date.now() - attempt.startedAt.getTime() < STALE_AFTER;
				if (active)
					throw new ConflictException(
						"The sender may still be active. Wait before reviewing this submission.",
					);
				if (input.action === "check") {
					const evidence = await tx.emailMessage.findFirst({
						where: {
							rfcMessageId: normaliseMessageId(attempt.messageId),
							direction: "OUTBOUND",
							...ownMailMessages(userId),
							...(attempt.fromEmail
								? {
										fromEmail: {
											equals: attempt.fromEmail,
											mode: "insensitive",
										},
									}
								: {}),
						},
						select: { id: true, fromEmail: true },
					});
					await tx.emailSendAttempt.update({
						where: { id: attempt.id },
						data: {
							evidenceMessageId: evidence?.id ?? null,
							...(evidence && !attempt.fromEmail
								? { fromEmail: evidence.fromEmail }
								: {}),
							...(attempt.outcome === "SUBMITTING"
								? {
										outcome: "UNKNOWN",
										error:
											"Interrupted submission. The old sender may still finish; do not resend automatically.",
									}
								: {}),
						},
					});
					return {
						outcome: "CHECKED" as const,
						found: Boolean(evidence),
						message: evidence
							? "A matching sent copy exists. It does not prove acceptance for every recipient."
							: "No matching local sent copy. Absence does not prove non-delivery; sync and check the provider.",
					};
				}
				if (attempt.outcome === "SUBMITTING")
					throw new ConflictException(
						"Check the interrupted submission before making a decision.",
					);
				if (input.action === "retry-rejected") {
					if (
						attempt.outcome !== "PARTIAL" ||
						attempt.resolution ||
						!attempt.rejected.length
					)
						throw new ConflictException(
							"A retry draft already exists or exact rejected recipients are unavailable.",
						);
					const snapshot = snapshotSchema.parse(attempt.snapshot);
					const rejected = new Set(
						attempt.rejected.map((a) => a.toLowerCase()),
					);
					const accepted = new Set(
						attempt.accepted.map((a) => a.toLowerCase()),
					);
					const onlyRejected = (items: DeliverySnapshot["to"]) =>
						items.filter(
							(a) =>
								rejected.has(a.email.toLowerCase()) &&
								!accepted.has(a.email.toLowerCase()),
						);
					const to = onlyRejected(snapshot.to),
						cc = onlyRejected(snapshot.cc),
						bcc = onlyRejected(snapshot.bcc);
					if (!to.length && !cc.length && !bcc.length)
						throw new ConflictException(
							"No verified rejected recipients to retry.",
						);
					const files = await tx.emailSendAttemptAttachment.findMany({
						where: { attemptId: attempt.id },
					});
					await assertMailDraftSourceReadable(tx, userId, snapshot);
					await assertMailDraftAttachmentSources(tx, userId, {
						...snapshot,
						attachments: files,
					});
					const draft = await tx.emailDraft.create({
						data: {
							userId,
							subject: snapshot.subject,
							senderOwnerId: snapshot.senderOwnerId,
							senderAccountId: snapshot.senderAccountId,
							senderAliasId: snapshot.senderAliasId,
							trackingRequested: snapshot.trackingRequested,
							readReceiptRequested: snapshot.readReceiptRequested,
							urgent: snapshot.urgent,
							markPending: snapshot.markPending,
							privateNote: snapshot.privateNote,
							body: snapshot.body,
							bodyHtml: stripOwnMailTrackingPixels(
								snapshot.bodyHtml,
								(
									await tx.mailTracking.findMany({
										where: { attemptId: attempt.id, userId },
										select: { token: true },
									})
								).map((tracking) => tracking.token),
							),
							editorDocument: snapshot.editorDocument ?? Prisma.DbNull,
							composeMode: snapshot.composeMode,
							originMessageId: snapshot.originMessageId,
							threadId: snapshot.threadId,
							inReplyTo: snapshot.inReplyTo,
							references: snapshot.references,
							to,
							cc,
							bcc,
							attachments: {
								create: files.map((a) => {
									const meeting = meetingAttachmentText(a);
									const sanitized = meeting
										? removeMeetingParticipants(meeting)
										: null;
									const content =
										sanitized === null
											? a.content
											: new TextEncoder().encode(sanitized);
									return {
										filename: a.filename,
										mimeType:
											sanitized === null ? a.mimeType : meetingDraftMimeType,
										size: content.byteLength,
										content,
										contentId: a.contentId,
										sourceMessageId: a.sourceMessageId,
									};
								}),
							},
						},
					});
					await tx.emailSendAttempt.update({
						where: { id: attempt.id },
						data: { resolution: `RETRY_DRAFT_CREATED:${draft.id}` },
					});
					return { outcome: "DRAFT_CREATED" as const, draftId: draft.id };
				}
				if (input.action === "resolve-partial") {
					if (
						attempt.outcome !== "PARTIAL" ||
						input.acknowledgment !== "HANDLED_PARTIAL_RECIPIENTS"
					)
						throw new ConflictException(
							"Verify and handle both accepted and rejected recipients first.",
						);
					await tx.emailSendAttempt.update({
						where: { id: attempt.id },
						data: {
							resolution: "OWNER_HANDLED_PARTIAL",
							resolvedAt: new Date(),
						},
					});
					return { outcome: "PARTIAL_HANDLED" as const };
				}
				if (input.action === "confirm-sent") {
					if (attempt.outcome === "PARTIAL" || attempt.outcome === "REJECTED")
						throw new ConflictException(
							"A known rejected recipient cannot be reclassified as SMTP acceptance.",
						);
					if (
						input.acknowledgment !== "VERIFIED_ALL_RECIPIENTS" ||
						!attempt.fromEmail
					)
						throw new ConflictException(
							"Verify the actual sender and acceptance for every recipient first.",
						);
					await tx.emailSendAttempt.update({
						where: { id: attempt.id },
						data: {
							outcome: "ACCEPTED",
							resolution: "OWNER_CONFIRMED_ACCEPTED",
							resolvedAt: new Date(),
							finishedAt: attempt.finishedAt ?? new Date(),
							error: null,
						},
					});
					if (snapshotSchema.parse(attempt.snapshot).automaticReply)
						await tx.mailAutoReplyDelivery.updateMany({
							where: {
								attemptId: attempt.id,
								status: { in: ["UNKNOWN", "SENDING"] },
								mailboxAccount: { userId },
							},
							data: {
								status: "SENT",
								leaseId: null,
								leaseUntil: null,
								lastError: null,
							},
						});
					await tx.emailDraft.updateMany({
						where: { id: attempt.draftId ?? "", currentAttemptId: attempt.id },
						data: {
							status: "SENT",
							sentFrom: attempt.fromEmail,
							sentAt: attempt.startedAt,
							lastError: null,
						},
					});
					return { outcome: "ACCEPTED" as const };
				}
				if (attempt.outcome === "PARTIAL")
					throw new ConflictException(
						"Some recipients were accepted. Do not resend the whole draft. Verify all recipients before resolving this submission.",
					);
				if (
					attempt.outcome !== "REJECTED" &&
					input.acknowledgment !== "VERIFIED_AND_ACCEPT_DUPLICATE_RISK"
				)
					throw new ConflictException(
						"Manual retry requires explicit verification and acceptance of duplicate-delivery risk, including a late result from the old sender.",
					);
				const released = await tx.emailDraft.updateMany({
					where: {
						id: attempt.draftId ?? "",
						userId,
						currentAttemptId: attempt.id,
						status: "SENDING",
					},
					data: {
						status: "DRAFT",
						currentAttemptId: null,
						sentMessageId: null,
						sentFrom: null,
						sentAt: null,
						lastError: null,
					},
				});
				if (!released.count)
					throw new ConflictException(
						"This is no longer the current draft submission.",
					);
				await tx.emailSendAttempt.update({
					where: { id: attempt.id },
					data: {
						outcome: "RELEASED",
						resolution: "OWNER_ACCEPTED_DUPLICATE_RISK",
						resolvedAt: new Date(),
					},
				});
				return { outcome: "RELEASED" as const };
			},
			{ isolationLevel: "ReadCommitted" },
		);
		if (state.outcome === "ACCEPTED") {
			try {
				return await this.archive(input.attemptId, userId);
			} catch (error) {
				if (
					error instanceof ForbiddenException ||
					error instanceof NotFoundException
				)
					return state;
				throw error;
			}
		}
		return state;
	}
}
