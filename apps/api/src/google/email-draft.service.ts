import { createHash, randomUUID } from "node:crypto";
import { type Db, EmailDraftStatus, Prisma } from "@crm/db";
import {
	MAX_MAIL_ATTACHMENT_BYTES,
	MAX_MAIL_ATTACHMENTS_BYTES,
	readMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { assertDistributedSender } from "../mail/distributed-sender";
import { MailDelivery, type RecoveryAction } from "../mail/mail-delivery";
import { assertInlineImage, decodeMailAsset } from "../mail/mail-inline-image";
import { stripOwnMailTrackingPixels } from "../mail/mail-tracking-content";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { assertMailDraftEditable } from "../mail-automation/mail-job-lock";
import { MailSubmissionError } from "../zoho/mail-submission";
import {
	type ZohoMailSendResult,
	ZohoSmtpService,
} from "../zoho/zoho-smtp.service";
import { ConversationService } from "./conversation.service";
import type { DraftRecipientInput, SaveDraftInput } from "./google.contracts";
import {
	assertMailDraftSourceReadable,
	MAIL_DRAFT_SOURCE_SELECT,
	type MailDraftSourceFields,
	mailDraftSourceReadable,
} from "./mail-draft-access";
import { assertMailDraftAttachmentSources } from "./mail-draft-attachment-access";
import {
	inlineContentId,
	quotedImageWidths,
	unscaledQuoteImages,
} from "./mail-quote-images";

export const MAX_ATTACHMENT_BYTES = MAX_MAIL_ATTACHMENT_BYTES;
export const MAX_MESSAGE_BYTES = MAX_MAIL_ATTACHMENTS_BYTES;

export const DRAFT_SELECT = {
	id: true,
	userId: true,
	senderOwnerId: true,
	senderAccountId: true,
	senderAliasId: true,
	trackingRequested: true,
	readReceiptRequested: true,
	urgent: true,
	markPending: true,
	privateNote: true,
	threadId: true,
	inReplyTo: true,
	references: true,
	to: true,
	cc: true,
	bcc: true,
	subject: true,
	body: true,
	editorDocument: true,
	bodyHtml: true,
	composeMode: true,
	originMessageId: true,
	status: true,
	lastError: true,
	sentMessageId: true,
	currentAttemptId: true,
	currentAttempt: { select: { outcome: true, resolvedAt: true } },
	sentFrom: true,
	sentAt: true,
	createdAt: true,
	updatedAt: true,
	attachments: {
		select: {
			id: true,
			filename: true,
			mimeType: true,
			size: true,
			contentId: true,
		},
		orderBy: { filename: "asc" as const },
	},
} as const;

const DRAFT_SEND_SELECT = {
	...DRAFT_SELECT,
	attachments: {
		select: {
			id: true,
			filename: true,
			mimeType: true,
			size: true,
			content: true,
			contentId: true,
			sourceMessageId: true,
		},
		orderBy: { filename: "asc" as const },
	},
} as const;

type DraftAddress = { email: string; name: string | null };
type DraftSendRow = Prisma.EmailDraftGetPayload<{
	select: typeof DRAFT_SEND_SELECT;
}>;

@Injectable()
export class EmailDraftService {
	private readonly delivery: MailDelivery;
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly smtp: ZohoSmtpService,
		private readonly conversations: ConversationService,
	) {
		this.delivery = new MailDelivery(db, conversations);
	}

	async sendAttempts(userId: string) {
		return this.delivery.list(userId);
	}
	async sendHistory(userId: string, cursor?: string, failedOnly = false) {
		return this.delivery.history(userId, cursor, failedOnly);
	}
	async sendAttempt(attemptId: string, userId: string) {
		return this.delivery.detail(attemptId, userId);
	}
	async attemptAttachment(
		attemptId: string,
		attachmentId: string,
		userId: string,
	) {
		return this.delivery.attachment(attemptId, attachmentId, userId);
	}
	async recoverSend(input: RecoveryAction, userId: string) {
		return this.delivery.recover(input, userId);
	}

	async attachmentContent(
		draftId: string,
		attachmentId: string,
		userId: string,
		preview: boolean,
	) {
		await requireWorkspaceRole(this.db, userId);
		const draft = await this.db.emailDraft.findFirst({
			where: { id: draftId, userId },
			select: MAIL_DRAFT_SOURCE_SELECT,
		});
		if (!draft) throw new NotFoundException("Draft not found.");
		await new AccessService(this.db).assert(
			userId,
			"mail",
			preview ? "read" : "download",
		);
		await assertMailDraftSourceReadable(this.db, userId, draft, true);
		const row = await this.db.emailDraftAttachment.findFirst({
			where: { id: attachmentId, draftId, draft: { userId } },
			select: {
				filename: true,
				mimeType: true,
				size: true,
				content: true,
				contentId: true,
				sourceMessageId: true,
			},
		});
		if (!row) throw new NotFoundException("Attachment not found.");
		await assertMailDraftAttachmentSources(this.db, userId, {
			...draft,
			attachments: [row],
		});
		return {
			filename: row.filename,
			mimeType: row.mimeType,
			size: row.size,
			content: row.content,
		};
	}

	async inlineAsset(draftId: string, assetId: string, userId: string) {
		const draft = await this.findOwned(
			draftId,
			userId,
			MAIL_DRAFT_SOURCE_SELECT,
		);
		const row = await this.db.emailDraftAttachment.findFirst({
			where: { draftId, contentId: `${assetId}@crm.local`, draft: { userId } },
			select: {
				filename: true,
				mimeType: true,
				size: true,
				content: true,
				sourceMessageId: true,
			},
		});
		if (!row) throw new NotFoundException("Inline image not found.");
		await assertMailDraftAttachmentSources(this.db, userId, {
			...draft,
			attachments: [row],
		});
		assertInlineImage(row.content, row.mimeType);
		return {
			filename: row.filename,
			mimeType: row.mimeType,
			size: row.size,
			content: row.content,
		};
	}

	async list(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const rows = await this.db.emailDraft.findMany({
			where: {
				userId,
				NOT: {
					status: "SENDING",
					currentAttempt: { outcome: "PARTIAL", resolvedAt: { not: null } },
				},
				status: {
					in: [
						EmailDraftStatus.DRAFT,
						EmailDraftStatus.SENDING,
						EmailDraftStatus.FAILED,
					],
				},
			},
			orderBy: { updatedAt: "desc" },
			select: DRAFT_SELECT,
		});
		const visible = [];
		for (const row of rows) {
			if (await mailDraftSourceReadable(this.db, userId, row))
				visible.push(presentDraft(row));
		}
		return visible;
	}

	async get(draftId: string, userId: string) {
		const row = await this.findOwned(draftId, userId, {
			...DRAFT_SELECT,
			attachments: {
				...DRAFT_SELECT.attachments,
				select: { ...DRAFT_SELECT.attachments.select, sourceMessageId: true },
			},
		});
		const draft = presentDraft(row);
		if (!row.originMessageId || !row.editorDocument) return draft;
		const quotedAssets = row.attachments.filter(
			(file) => file.contentId && file.sourceMessageId === row.originMessageId,
		);
		if (!quotedAssets.length) return draft;
		const document = readMailDocument(row.editorDocument);
		const missing = unscaledQuoteImages(document);
		if (!missing.size) return draft;
		const source = await this.db.emailMessage.findUnique({
			where: { id: row.originMessageId },
			select: {
				bodyHtml: true,
				attachments: {
					where: { contentId: { not: null } },
					select: { filename: true, size: true, contentId: true },
				},
			},
		});
		if (!source?.bodyHtml) return draft;
		const widths = quotedImageWidths(source.bodyHtml);
		for (const file of quotedAssets) {
			const nodes = missing.get(file.contentId?.split("@")[0] ?? "");
			if (!nodes) continue;
			const matches = source.attachments.filter(
				(original) =>
					original.filename === file.filename && original.size === file.size,
			);
			const [original] = matches;
			if (!original || matches.length !== 1) continue;
			const width = widths.get(inlineContentId(original.contentId));
			if (width !== undefined) for (const attrs of nodes) attrs.width = width;
		}
		return { ...draft, editorDocument: document };
	}

	async save(input: SaveDraftInput, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const sender = input.draftId
			? await this.findOwned(input.draftId, userId, {
					senderOwnerId: true,
					senderAccountId: true,
				})
			: null;
		await this.assertReplyAccess(
			{
				...input,
				senderOwnerId: sender?.senderOwnerId,
				senderAccountId: sender?.senderAccountId,
			},
			userId,
		);
		const data = {
			trackingRequested: input.trackingRequested,
			readReceiptRequested: input.readReceiptRequested,
			urgent: input.urgent,
			markPending: input.markPending,
			privateNote:
				input.privateNote === undefined ? undefined : input.privateNote || null,
			threadId: input.threadId ?? null,
			inReplyTo: input.inReplyTo ?? null,
			references: input.references ?? null,
			to: cleanAddresses(input.to),
			cc: cleanAddresses(input.cc),
			bcc: cleanAddresses(input.bcc),
			subject: input.subject ?? "",
			body: input.body ?? "",
			status: EmailDraftStatus.DRAFT,
			lastError: null,
		};

		if (input.draftId) {
			const current = await this.findOwned(input.draftId, userId, {
				id: true,
				status: true,
				lastError: true,
			});
			if (
				current.status === EmailDraftStatus.SENT ||
				current.status === EmailDraftStatus.SENDING
			) {
				throw new ConflictException(
					current.status === EmailDraftStatus.SENDING
						? (current.lastError ??
								"This draft is being sent and cannot be edited.")
						: "A sent message cannot be edited as a draft.",
				);
			}
			const draftId = input.draftId;
			return this.db.$transaction(
				async (tx) => {
					await this.lockEditableDraft(tx, draftId, userId);
					const locked = await tx.emailDraft.findFirstOrThrow({
						where: { id: draftId, userId },
						select: DRAFT_SELECT,
					});
					if (
						!input.expectedContentVersion ||
						input.expectedContentVersion !== contentVersion(locked)
					) {
						throw new ConflictException(
							"This draft has changed. Your local edits have not been saved. Reopen the latest draft before editing it again.",
						);
					}
					if (locked.editorDocument && input.editorDocument === undefined)
						throw new ConflictException(
							"This rich-text draft requires the current editor. Reopen it before editing.",
						);
					const body = richDraftBody(input.editorDocument, locked.attachments);
					const row = await tx.emailDraft.update({
						where: { id: draftId },
						data: { ...data, ...body },
						select: DRAFT_SELECT,
					});
					return presentDraft(row);
				},
				{ isolationLevel: "ReadCommitted" },
			);
		}

		const row = await this.db.emailDraft.create({
			data: {
				userId,
				...data,
				composeMode: input.composeMode,
				originMessageId: input.originMessageId,
				...richDraftBody(input.editorDocument, []),
			},
			select: DRAFT_SELECT,
		});
		return presentDraft(row);
	}

	async addAttachment(
		input: {
			draftId: string;
			filename: string;
			mimeType?: string | null;
			contentBase64: string;
			inline?: boolean;
		},
		userId: string,
	) {
		await requireWorkspaceRole(this.db, userId);
		const content = decodeMailAsset(input.contentBase64);
		if (content.length === 0) {
			throw new BadRequestException("The attachment is empty.");
		}
		assertAttachmentSize(content.length, 0);
		if (input.inline) assertInlineImage(content, input.mimeType);
		return this.db.$transaction(
			async (tx) => {
				await this.lockEditableDraft(tx, input.draftId, userId);
				const file = {
					draftId: input.draftId,
					filename: input.filename.trim(),
					mimeType: input.mimeType?.trim() || null,
					size: content.length,
					content: new Uint8Array(content),
				};
				const select = {
					id: true,
					filename: true,
					mimeType: true,
					size: true,
					contentId: true,
				} as const;
				const existing = await tx.emailDraftAttachment.findFirst({
					where: {
						...file,
						sourceMessageId: null,
						contentId: input.inline ? { not: null } : null,
					},
					orderBy: { createdAt: "asc" },
					select,
				});
				if (existing) return existing;
				const total = await tx.emailDraftAttachment.aggregate({
					where: { draftId: input.draftId },
					_sum: { size: true },
				});
				assertAttachmentSize(content.length, total._sum.size ?? 0);
				return tx.emailDraftAttachment.create({
					data: {
						...file,
						contentId: input.inline ? `image-${randomUUID()}@crm.local` : null,
					},
					select,
				});
			},
			{ isolationLevel: "ReadCommitted" },
		);
	}

	async removeAttachment(
		input: { draftId: string; attachmentId: string },
		userId: string,
	) {
		await requireWorkspaceRole(this.db, userId);
		return this.db.$transaction(
			async (tx) => {
				await this.lockEditableDraft(tx, input.draftId, userId);
				const result = await tx.emailDraftAttachment.deleteMany({
					where: { id: input.attachmentId, draftId: input.draftId },
				});
				if (result.count === 0)
					throw new NotFoundException("Attachment not found.");
				return { deleted: true };
			},
			{ isolationLevel: "ReadCommitted" },
		);
	}

	async remove(
		draftId: string,
		userId: string,
		expectedContentVersion?: string,
		expectedAttachmentIds?: string[],
	) {
		await requireWorkspaceRole(this.db, userId);
		return this.db.$transaction(
			async (tx) => {
				await this.lockEditableDraft(tx, draftId, userId);
				const current = await tx.emailDraft.findFirstOrThrow({
					where: { id: draftId, userId },
					select: DRAFT_SELECT,
				});
				if (
					expectedContentVersion !== undefined &&
					expectedContentVersion !== contentVersion(current)
				)
					throw new ConflictException(
						"This draft has changed and was not deleted.",
					);
				assertAttachmentSnapshot(current.attachments, expectedAttachmentIds);
				await tx.emailDraft.delete({ where: { id: draftId } });
				return { deleted: true };
			},
			{ isolationLevel: "ReadCommitted" },
		);
	}

	async send(
		draftId: string,
		userId: string,
		expectedContentVersion?: string,
		expectedAttachmentIds?: string[],
		expectedSender?: string,
		scheduledJobId?: string,
	) {
		await new AccessService(this.db).assert(userId, "mail", "send");
		const state = await this.findOwned(draftId, userId, {
			id: true,
			senderOwnerId: true,
			senderAccountId: true,
			status: true,
			sentMessageId: true,
			currentAttemptId: true,
		});
		if (state.senderAccountId)
			await assertMailboxAccount(
				this.db,
				userId,
				state.senderAccountId,
				"send",
			);
		else
			await new AccessService(this.db).assertMailbox(
				userId,
				state.senderOwnerId ?? userId,
				"send",
			);
		if (state.currentAttemptId) {
			const attempt = await this.db.emailSendAttempt.findFirst({
				where: { id: state.currentAttemptId, userId },
			});
			if (attempt?.outcome === "ACCEPTED")
				return this.delivery.archive(attempt.id, userId);
			if (state.status === EmailDraftStatus.SENT)
				throw new ConflictException(
					"The submission result changed. Open submission recovery; do not resend or record full acceptance.",
				);
		}
		if (state.status === EmailDraftStatus.SENT && state.sentMessageId) {
			const draft = await this.findOwned(draftId, userId, DRAFT_SEND_SELECT);
			await this.assertReplyAccess(draft, userId);
			return this.recordSentDraft(draft, userId);
		}

		const snapshot = await this.db.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT id FROM "emailDraft" WHERE id = ${draftId} AND "userId" = ${userId} FOR UPDATE`;
				await assertMailDraftEditable(tx, draftId, scheduledJobId);
				const claim = await tx.emailDraft.updateMany({
					where: {
						id: draftId,
						userId,
						status: { in: [EmailDraftStatus.DRAFT, EmailDraftStatus.FAILED] },
					},
					data: { status: EmailDraftStatus.SENDING, lastError: null },
				});
				if (claim.count === 0) return null;
				const current = await tx.emailDraft.findFirstOrThrow({
					where: { id: draftId, userId },
					select: DRAFT_SEND_SELECT,
				});
				if (
					expectedContentVersion !== undefined &&
					expectedContentVersion !== contentVersion(current)
				)
					throw new ConflictException(
						"This draft has changed and was not sent. Reopen the latest draft before sending.",
					);
				assertAttachmentSnapshot(current.attachments, expectedAttachmentIds);
				if (current.editorDocument) {
					const rendered = richDraftBody(
						current.editorDocument,
						current.attachments,
					);
					if (
						rendered.body !== current.body ||
						rendered.bodyHtml !== current.bodyHtml
					)
						throw new ConflictException(
							"The rich-text draft derivatives changed. Reopen and save it before sending.",
						);
				}
				await this.assertReplyAccess(current, userId, tx);
				await assertMailDraftAttachmentSources(tx, userId, current);
				assertOrdinaryMailRecipients(current);
				const attempt = await this.delivery.claim(
					tx,
					{
						...current,
						contentVersion: contentVersion(current),
					},
					expectedSender,
				);
				return {
					...current,
					bodyHtml: attempt.snapshot.bodyHtml,
					submissionAttachments: attempt.attachments,
					senderOwnerId: attempt.snapshot.senderOwnerId,
					senderAccountId: attempt.snapshot.senderAccountId,
					senderAliasId: attempt.snapshot.senderAliasId,
					readReceiptRequested: attempt.snapshot.readReceiptRequested,
					sentMessageId: attempt.messageId,
					currentAttemptId: attempt.id,
					expectedMailbox: attempt.mailbox,
					submissionDate: attempt.startedAt,
				};
			},
			{ isolationLevel: "ReadCommitted", timeout: 30_000, maxWait: 10_000 },
		);
		if (!snapshot) {
			const draft = await this.findOwned(draftId, userId, DRAFT_SEND_SELECT);
			if (draft.currentAttemptId) {
				const attempt = await this.db.emailSendAttempt.findFirst({
					where: { id: draft.currentAttemptId, userId },
				});
				if (attempt?.outcome === "ACCEPTED")
					return this.delivery.archive(attempt.id, userId);
			} else if (
				draft.status === EmailDraftStatus.SENT &&
				draft.sentMessageId
			) {
				await this.assertReplyAccess(draft, userId);
				return this.recordSentDraft(draft, userId);
			}
			throw new ConflictException(
				draft.lastError ?? "This draft is already being sent.",
			);
		}
		const draft = snapshot;
		const to = addressesOf(draft.to);
		const cc = addressesOf(draft.cc);
		const bcc = addressesOf(draft.bcc);
		const sentMessageId = snapshot.sentMessageId;
		let result: ZohoMailSendResult;
		try {
			result = await this.smtp.send(snapshot.senderOwnerId ?? userId, {
				actorId: userId,
				accountId: snapshot.senderAccountId ?? undefined,
				aliasId: snapshot.senderAliasId,
				expectedMailbox: snapshot.expectedMailbox,
				date: snapshot.submissionDate,
				to: to.map((entry) => entry.email),
				cc: cc.map((entry) => entry.email),
				bcc: bcc.map((entry) => entry.email),
				subject: draft.subject,
				body: draft.body,
				html: draft.bodyHtml ?? undefined,
				inReplyTo: draft.inReplyTo ?? undefined,
				references: draft.references ?? undefined,
				messageId: `<${sentMessageId}>`,
				readReceiptRequested: snapshot.readReceiptRequested,
				urgent: snapshot.urgent,
				attachments: draft.submissionAttachments.map((attachment) => ({
					filename: attachment.filename,
					content: Buffer.from(attachment.content),
					contentType: attachment.mimeType,
					cid: attachment.contentId ?? undefined,
				})),
			});
		} catch (error) {
			const failure =
				error instanceof MailSubmissionError
					? error
					: new MailSubmissionError("uncertain");
			try {
				await this.delivery.settle(snapshot.currentAttemptId, failure);
			} catch {
				throw new ConflictException(failure.message);
			}
			if (failure.outcome === "rejected") throw failure;
			throw new ConflictException(failure.message);
		}
		try {
			await this.delivery.settle(snapshot.currentAttemptId, result);
			return await this.delivery.archive(snapshot.currentAttemptId, userId);
		} catch {
			const message =
				"The mail server accepted this submission, but CRM could not finish recording the result. Do not resend; open submission recovery.";
			try {
				await this.db.emailDraft.updateMany({
					where: {
						id: draftId,
						currentAttemptId: snapshot.currentAttemptId,
						status: "SENDING",
					},
					data: { lastError: message },
				});
			} catch {}
			throw new ConflictException(message);
		}
	}

	private async lockEditableDraft(
		tx: Prisma.TransactionClient,
		draftId: string,
		userId: string,
	) {
		const result = await tx.emailDraft.updateMany({
			where: {
				id: draftId,
				userId,
				status: { in: [EmailDraftStatus.DRAFT, EmailDraftStatus.FAILED] },
			},
			data: {
				status: EmailDraftStatus.DRAFT,
				lastError: null,
				updatedAt: new Date(),
			},
		});
		if (result.count > 0) {
			await assertMailDraftEditable(tx, draftId);
			return;
		}
		const draft = await tx.emailDraft.findFirst({
			where: { id: draftId, userId },
			select: { id: true, lastError: true },
		});
		if (!draft) throw new NotFoundException("Draft not found.");
		throw new ConflictException(
			draft.lastError ?? "A sending or sent draft cannot be changed.",
		);
	}

	private async assertReplyAccess(
		input: MailDraftSourceFields & { senderOwnerId?: string | null },
		userId: string,
		client: Prisma.TransactionClient = this.db,
	) {
		if (
			input.composeMode === "FORWARD" &&
			(input.threadId || input.inReplyTo || input.references)
		)
			throw new BadRequestException(
				"A forward must start a new conversation without reply headers.",
			);
		const account = input.senderAccountId
			? await client.mailboxAccount.findUnique({
					where: { id: input.senderAccountId },
					select: { userId: true },
				})
			: null;
		await assertDistributedSender(
			client,
			userId,
			input.originMessageId,
			account?.userId ?? input.senderOwnerId,
		);
		await assertMailDraftSourceReadable(client, userId, input);
	}

	private async recordSentDraft(draft: DraftSendRow, userId: string) {
		if (!draft.sentMessageId)
			throw new ConflictException("Sent draft has no Message-ID.");
		const user = await this.db.user.findUnique({
			where: { id: userId },
			select: { name: true, email: true },
		});
		const fromEmail = draft.sentFrom ?? user?.email;
		if (!fromEmail)
			throw new ConflictException("Sent draft has no sender address.");
		const message = await this.conversations.recordOutbound(
			{
				messageId: draft.sentMessageId,
				fromEmail,
				fromName: user?.name ?? null,
				to: addressesOf(draft.to),
				cc: addressesOf(draft.cc),
				bcc: addressesOf(draft.bcc),
				subject: draft.subject,
				body: draft.body,
				bodyHtml: stripOwnMailTrackingPixels(
					draft.bodyHtml,
					(
						await this.db.mailTracking.findMany({
							where: { userId, attempt: { draftId: draft.id } },
							select: { token: true },
						})
					).map((tracking) => tracking.token),
				),
				sentAt: draft.sentAt ?? new Date(),
				threadId: draft.threadId,
				inReplyTo: draft.inReplyTo,
				attachments: draft.attachments.map((attachment) => ({
					filename: attachment.filename,
					mimeType: attachment.mimeType,
					size: attachment.size,
					content: Buffer.from(attachment.content),
					contentId: attachment.contentId,
				})),
			},
			userId,
		);
		return {
			messageId: draft.sentMessageId,
			threadId: message.threadId,
			status: EmailDraftStatus.SENT,
		};
	}

	private async findOwned<T extends Prisma.EmailDraftSelect>(
		draftId: string,
		userId: string,
		select: T,
	): Promise<Prisma.EmailDraftGetPayload<{ select: T }>> {
		await requireWorkspaceRole(this.db, userId);
		const source = await this.db.emailDraft.findFirst({
			where: { id: draftId, userId },
			select: MAIL_DRAFT_SOURCE_SELECT,
		});
		if (!source) throw new NotFoundException("Draft not found.");
		await assertMailDraftSourceReadable(this.db, userId, source);
		const row = await this.db.emailDraft.findFirst({
			where: { id: draftId, userId },
			select,
		});
		if (!row) throw new NotFoundException("Draft not found.");
		return row as Prisma.EmailDraftGetPayload<{ select: T }>;
	}
}

function richDraftBody(
	document: unknown,
	attachments: {
		id: string;
		contentId?: string | null;
		mimeType: string | null;
	}[],
) {
	if (document === undefined)
		return { editorDocument: Prisma.DbNull, bodyHtml: null };
	try {
		const rendered = renderMailDocument(
			document,
			attachments.flatMap((attachment) =>
				attachment.contentId
					? [
							{
								id: attachment.contentId.split("@")[0] ?? "",
								cid: attachment.contentId,
								mimeType: attachment.mimeType ?? "",
							},
						]
					: [],
			),
		);
		return {
			editorDocument: rendered.document as unknown as Prisma.InputJsonValue,
			body: rendered.text,
			bodyHtml: rendered.html,
		};
	} catch (error) {
		throw new BadRequestException(
			error instanceof Error ? error.message : "Invalid mail document.",
		);
	}
}

function cleanAddresses(value: readonly DraftRecipientInput[]): DraftAddress[] {
	const seen = new Set<string>();
	const result: DraftAddress[] = [];
	for (const entry of value) {
		const email = entry.email.trim().toLowerCase();
		if (!email || seen.has(email)) continue;
		seen.add(email);
		result.push({ email, name: entry.name?.trim() || null });
	}
	return result;
}

function addressesOf(value: unknown): DraftAddress[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((entry) => {
		if (typeof entry !== "object" || entry === null) return [];
		const record = entry as Record<string, unknown>;
		if (typeof record.email !== "string") return [];
		return [
			{
				email: record.email.trim().toLowerCase(),
				name: typeof record.name === "string" ? record.name : null,
			},
		];
	});
}

export function assertAttachmentSize(size: number, total: number): void {
	if (size > MAX_ATTACHMENT_BYTES) {
		throw new BadRequestException("Each attachment must be 10 MB or smaller.");
	}
	if (total + size > MAX_MESSAGE_BYTES) {
		throw new BadRequestException(
			"Attachments in one message cannot exceed 20 MB.",
		);
	}
}

function assertAttachmentSnapshot(
	attachments: { id: string }[],
	expected?: string[],
) {
	if (expected === undefined) return;
	if (
		JSON.stringify(attachments.map((item) => item.id).sort()) !==
		JSON.stringify([...expected].sort())
	)
		throw new ConflictException(
			"The draft attachments changed. Reopen the latest draft before sending or deleting it.",
		);
}

export function contentVersion(draft: {
	senderOwnerId?: string | null;
	senderAccountId?: string | null;
	senderAliasId?: string | null;
	trackingRequested?: boolean;
	readReceiptRequested?: boolean;
	urgent?: boolean;
	markPending?: boolean;
	privateNote?: string | null;
	threadId: string | null;
	inReplyTo: string | null;
	references: string | null;
	to: unknown;
	cc: unknown;
	bcc: unknown;
	subject: string;
	body: string;
	editorDocument?: unknown;
	composeMode?: string;
	originMessageId?: string | null;
}) {
	return createHash("sha256")
		.update(
			JSON.stringify([
				draft.threadId,
				draft.inReplyTo,
				draft.references,
				addressesOf(draft.to),
				addressesOf(draft.cc),
				addressesOf(draft.bcc),
				draft.subject,
				draft.body,
				draft.editorDocument ?? null,
				draft.composeMode ?? "NEW",
				draft.originMessageId ?? null,
				draft.senderOwnerId ?? null,
				draft.senderAccountId ?? null,
				draft.senderAliasId ?? null,
				draft.trackingRequested ?? false,
				draft.readReceiptRequested ?? false,
				...(draft.urgent || draft.markPending || draft.privateNote
					? [
							draft.urgent ?? false,
							draft.markPending ?? false,
							draft.privateNote ?? null,
						]
					: []),
			]),
		)
		.digest("hex");
}

export function presentDraft(draft: {
	senderOwnerId?: string | null;
	senderAccountId?: string | null;
	senderAliasId?: string | null;
	trackingRequested?: boolean;
	readReceiptRequested?: boolean;
	urgent?: boolean;
	markPending?: boolean;
	privateNote?: string | null;
	currentAttempt: {
		outcome: Prisma.EmailSendAttemptGetPayload<object>["outcome"];
	} | null;
	id: string;
	threadId: string | null;
	inReplyTo: string | null;
	references: string | null;
	to: unknown;
	cc: unknown;
	bcc: unknown;
	subject: string;
	body: string;
	editorDocument?: Prisma.JsonValue | null;
	bodyHtml?: string | null;
	composeMode?: string;
	originMessageId?: string | null;
	status: EmailDraftStatus;
	lastError: string | null;
	sentMessageId: string | null;
	sentFrom: string | null;
	sentAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
	attachments: {
		id: string;
		filename: string;
		mimeType: string | null;
		size: number;
		contentId?: string | null;
	}[];
}) {
	const editorDocument: unknown = draft.editorDocument ?? null;
	const composeMode: "NEW" | "REPLY" | "FORWARD" =
		draft.composeMode === "REPLY"
			? "REPLY"
			: draft.composeMode === "FORWARD"
				? "FORWARD"
				: "NEW";
	return {
		id: draft.id,
		senderOwnerId: draft.senderOwnerId ?? null,
		senderAccountId: draft.senderAccountId ?? null,
		senderAliasId: draft.senderAliasId ?? null,
		trackingRequested: draft.trackingRequested ?? false,
		readReceiptRequested: draft.readReceiptRequested ?? false,
		urgent: draft.urgent ?? false,
		markPending: draft.markPending ?? false,
		privateNote: draft.privateNote ?? null,
		contentVersion: contentVersion(draft),
		threadId: draft.threadId,
		inReplyTo: draft.inReplyTo,
		references: draft.references,
		to: addressesOf(draft.to),
		cc: addressesOf(draft.cc),
		bcc: addressesOf(draft.bcc),
		subject: draft.subject,
		body: draft.body,
		editorDocument,
		bodyHtml: draft.bodyHtml ?? null,
		composeMode,
		originMessageId: draft.originMessageId ?? null,
		status: draft.status,
		submissionOutcome: draft.currentAttempt?.outcome ?? null,
		lastError: draft.lastError,
		sentMessageId: draft.sentMessageId,
		sentFrom: draft.sentFrom,
		sentAt: draft.sentAt?.toISOString() ?? null,
		createdAt: draft.createdAt.toISOString(),
		updatedAt: draft.updatedAt.toISOString(),
		attachments: draft.attachments.map(
			({ id, filename, mimeType, size, contentId }) => ({
				id,
				filename,
				mimeType,
				size,
				contentId,
			}),
		),
	};
}

export function assertOrdinaryMailRecipients(draft: {
	to: unknown;
	cc: unknown;
	bcc: unknown;
}) {
	const count =
		addressesOf(draft.to).length +
		addressesOf(draft.cc).length +
		addressesOf(draft.bcc).length;
	if (count === 0)
		throw new BadRequestException("A recipient is required to send mail.");
	if (count > 100)
		throw new BadRequestException(
			"To, Cc, and Bcc can have up to 100 addresses combined.",
		);
}
