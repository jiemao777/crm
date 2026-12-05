import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { type Db, Prisma } from "@crm/db";
import {
	personalizeMailDocument,
	replaceMailVariables,
} from "@crm/db/mail-bulk";
import { renderMailDocument } from "@crm/db/mail-content";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import {
	assertOrdinaryMailRecipients,
	contentVersion,
	DRAFT_SELECT,
	EmailDraftService,
} from "../google/email-draft.service";
import {
	MAIL_DRAFT_SOURCE_SELECT,
	mailDraftSourceReadCache,
} from "../google/mail-draft-access";
import { assertMailDraftAttachmentSources } from "../google/mail-draft-attachment-access";
import type {
	BulkMailInput,
	ScheduleMailInput,
} from "./mail-automation.contracts";
import { assertMailDraftEditable } from "./mail-job-lock";
import { mailJobPermissions } from "./mail-job-permissions";
import { mailSendQueueEnabled } from "./mail-queue-runtime";

type DraftRow = Prisma.EmailDraftGetPayload<{ select: typeof DRAFT_SELECT }>;
const LEASE_MS = 15 * 60_000;
const jobSelect = {
	id: true,
	draftId: true,
	bulkId: true,
	status: true,
	scheduledAt: true,
	expectedSender: true,
	lastError: true,
	version: true,
	createdAt: true,
	updatedAt: true,
	draft: {
		select: {
			...MAIL_DRAFT_SOURCE_SELECT,
			subject: true,
			to: true,
			sentAt: true,
		},
	},
} as const;

export function validateScheduledAt(value: string, now = Date.now()) {
	const date = new Date(value);
	if (
		!Number.isFinite(date.getTime()) ||
		date.getTime() < now - 5_000 ||
		date.getTime() > now + 366 * 24 * 60 * 60_000
	)
		throw new BadRequestException("Choose a send time within the next year.");
	return date;
}

function bulkDocument(
	value: Prisma.JsonValue,
	recipient: BulkMailInput["recipients"][number],
	assets: Map<string, string>,
) {
	return personalizeMailDocument(
		value,
		recipient,
		assets,
	) as unknown as Prisma.InputJsonValue;
}

function presentJob(
	row: Prisma.MailSendJobGetPayload<{ select: typeof jobSelect }>,
	contentVisible = true,
) {
	const { draft, expectedSender, lastError, ...metadata } = row;
	return {
		...metadata,
		expectedSender: contentVisible ? expectedSender : "",
		lastError: contentVisible ? lastError : null,
		contentHidden: !contentVisible,
		scheduledAt: row.scheduledAt.toISOString(),
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		draft: {
			subject: contentVisible ? draft.subject : "",
			to: contentVisible ? jobRecipientEmails(draft.to) : [],
			sentAt: contentVisible ? (draft.sentAt?.toISOString() ?? null) : null,
		},
		canCancel: row.status === "PENDING",
	};
}

function jobRecipientEmails(value: unknown): string[] {
	return Array.isArray(value)
		? value.flatMap((item) =>
				typeof item === "object" &&
				item !== null &&
				typeof item.email === "string"
					? [item.email]
					: [],
			)
		: [];
}

@Injectable()
export class MailSendJobsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(EmailDraftService) private readonly drafts: EmailDraftService,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async list(userId: string) {
		await this.access.assert(userId, "mail", "read");
		await this.reconcileReviewed(userId);
		const [jobs, bulk] = await Promise.all([
			this.db.mailSendJob.findMany({
				where: { userId },
				select: jobSelect,
				orderBy: { createdAt: "desc" },
				take: 200,
			}),
			this.db.mailBulkJob.findMany({
				where: { userId },
				select: {
					id: true,
					sourceDraftId: true,
					subject: true,
					status: true,
					intervalSeconds: true,
					stopOnError: true,
					version: true,
					createdAt: true,
					jobs: { select: { status: true } },
				},
				orderBy: { createdAt: "desc" },
				take: 50,
			}),
		]);
		const visible = new Map<string, boolean>();
		const sourceReadable = mailDraftSourceReadCache(this.db, userId);
		const presentedJobs = [];
		for (const row of jobs) {
			const readable = await sourceReadable(row.draft);
			visible.set(row.draftId, readable);
			presentedJobs.push(presentJob(row, readable));
		}
		const presentedBulk = [];
		for (const { jobs: items, createdAt, sourceDraftId, ...row } of bulk) {
			let readable = visible.get(sourceDraftId);
			if (readable === undefined) {
				const source = await this.db.emailDraft.findFirst({
					where: { id: sourceDraftId, userId },
					select: MAIL_DRAFT_SOURCE_SELECT,
				});
				readable = !!source && (await sourceReadable(source));
			}
			presentedBulk.push({
				...row,
				subject: readable ? row.subject : "",
				contentHidden: !readable,
				createdAt: createdAt.toISOString(),
				total: items.length,
				counts: Object.fromEntries(
					[
						"PENDING",
						"RUNNING",
						"SENT",
						"FAILED",
						"REVIEW",
						"CANCELED",
						"BLOCKED",
					].map((status) => [
						status,
						items.filter((job) => job.status === status).length,
					]),
				),
			});
		}
		return {
			jobs: presentedJobs,
			bulk: presentedBulk,
		};
	}

	async bulkItems(
		userId: string,
		input: { bulkId: string; cursor?: string; limit: number },
	) {
		await this.access.assert(userId, "mail", "read");
		await this.reconcileReviewed(userId);
		const bulk = await this.db.mailBulkJob.findFirst({
			where: { id: input.bulkId, userId },
			select: { id: true },
		});
		if (!bulk) throw new NotFoundException("Bulk mail not found.");
		const where = { userId, bulkId: bulk.id };
		if (
			input.cursor &&
			!(await this.db.mailSendJob.findFirst({
				where: { ...where, id: input.cursor },
				select: { id: true },
			}))
		) {
			throw new BadRequestException("Invalid bulk mail cursor.");
		}
		const rows = await this.db.mailSendJob.findMany({
			where,
			select: jobSelect,
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
			take: input.limit + 1,
		});
		const items = [];
		const sourceReadable = mailDraftSourceReadCache(this.db, userId);
		for (const row of rows.slice(0, input.limit))
			items.push(presentJob(row, await sourceReadable(row.draft)));
		return {
			items,
			nextCursor: rows.length > input.limit ? (items.at(-1)?.id ?? null) : null,
		};
	}

	async schedule(userId: string, input: ScheduleMailInput) {
		const scheduledAt = validateScheduledAt(input.scheduledAt);
		await this.access.assert(userId, "mail", "send");
		if (!mailSendQueueEnabled())
			throw new ForbiddenException("The mail sending queue is disabled.");
		return this.db.$transaction(async (tx) => {
			const draft = await this.lockDraft(tx, userId, input);
			const sender = await this.validateSender(
				tx,
				userId,
				draft,
				input.expectedSender,
			);
			const row = await tx.mailSendJob.create({
				data: {
					userId,
					draftId: draft.id,
					scheduledAt,
					contentVersion: input.contentVersion,
					attachmentIds: input.attachmentIds,
					expectedSender: sender.sender,
					permissions: sender.permissions,
				},
				select: jobSelect,
			});
			return presentJob(row);
		});
	}

	async bulkSend(userId: string, input: BulkMailInput) {
		const scheduledAt = validateScheduledAt(input.scheduledAt);
		await this.access.assert(userId, "mail", "send");
		if (!mailSendQueueEnabled())
			throw new ForbiddenException("The mail sending queue is disabled.");
		const recipients = new Set(
			input.recipients.map((recipient) => recipient.email.toLowerCase()),
		);
		if (recipients.size !== input.recipients.length)
			throw new BadRequestException(
				"Remove duplicate recipients before starting a bulk send.",
			);
		return this.db.$transaction(
			async (tx) => {
				const source = await this.lockDraft(tx, userId, input, true);
				if ((source.cc as unknown[]).length || (source.bcc as unknown[]).length)
					throw new BadRequestException(
						"Remove CC and BCC recipients before creating individual bulk messages.",
					);
				const sender = await this.validateSender(
					tx,
					userId,
					source,
					input.expectedSender,
				);
				const attachments = await tx.emailDraftAttachment.findMany({
					where: { draftId: source.id },
				});
				if (
					attachments.reduce((sum, row) => sum + row.size, 0) *
						input.recipients.length >
					200 * 1024 * 1024
				)
					throw new BadRequestException(
						"The bulk attachment snapshots exceed 200 MB. Use fewer recipients.",
					);
				const bulk = await tx.mailBulkJob.create({
					data: {
						userId,
						sourceDraftId: source.id,
						subject: source.subject,
						intervalSeconds: input.intervalSeconds,
						stopOnError: input.stopOnError,
						nextSendAt: scheduledAt,
					},
				});
				for (const recipient of input.recipients) {
					const cloned = attachments.map((attachment) => {
						const id = randomUUID();
						return {
							...attachment,
							id,
							contentId: attachment.contentId ? `${id}@crm.local` : null,
						};
					});
					const assets = new Map<string, string>(
						attachments.flatMap((attachment, index): [string, string][] => {
							const clone = cloned[index];
							if (!clone)
								throw new Error("Missing cloned attachment identity.");
							return [
								[attachment.id, clone.id],
								...(attachment.contentId
									? [
											[
												attachment.contentId
													.replace(/[<>]/g, "")
													.split("@")[0] ?? attachment.id,
												clone.id,
											] as [string, string],
										]
									: []),
							];
						}),
					);
					const document = source.editorDocument
						? bulkDocument(source.editorDocument, recipient, assets)
						: null;
					const rendered = document
						? renderMailDocument(
								document,
								cloned.flatMap((attachment) =>
									attachment.contentId && attachment.mimeType
										? [
												{
													id: attachment.id,
													cid: attachment.contentId,
													mimeType: attachment.mimeType,
												},
											]
										: [],
								),
							)
						: null;
					const legacyHtml = source.bodyHtml?.replace(
						/cid:([^\s"'<>]+)/g,
						(match, cid: string) => {
							const mapped = assets.get(cid.split("@")[0] ?? "");
							return mapped ? `cid:${mapped}@crm.local` : match;
						},
					);
					const draft = await tx.emailDraft.create({
						data: {
							userId,
							senderOwnerId: source.senderOwnerId,
							senderAccountId: source.senderAccountId,
							senderAliasId: source.senderAliasId,
							trackingRequested: source.trackingRequested,
							readReceiptRequested: source.readReceiptRequested,
							urgent: source.urgent,
							markPending: source.markPending,
							privateNote: source.privateNote,
							to: [{ email: recipient.email, name: recipient.name || null }],
							cc: [],
							bcc: [],
							subject: replaceMailVariables(source.subject, recipient),
							body:
								rendered?.text ?? replaceMailVariables(source.body, recipient),
							bodyHtml:
								rendered?.html ??
								(legacyHtml
									? replaceMailVariables(legacyHtml, recipient, true)
									: null),
							editorDocument: document ?? Prisma.JsonNull,
							composeMode: source.composeMode,
							originMessageId: source.originMessageId,
							threadId: source.threadId,
							inReplyTo: source.inReplyTo,
							references: source.references,
							attachments: {
								create: cloned.map((attachment) => ({
									id: attachment.id,
									filename: attachment.filename,
									mimeType: attachment.mimeType,
									size: attachment.size,
									content: attachment.content,
									contentId: attachment.contentId,
									sourceMessageId: attachment.sourceMessageId,
								})),
							},
						},
						select: DRAFT_SELECT,
					});
					await tx.mailSendJob.create({
						data: {
							userId,
							draftId: draft.id,
							bulkId: bulk.id,
							scheduledAt,
							contentVersion: contentVersion(draft),
							attachmentIds: draft.attachments.map(
								(attachment) => attachment.id,
							),
							expectedSender: sender.sender,
							permissions: sender.permissions,
						},
					});
				}
				return { bulkId: bulk.id, count: input.recipients.length };
			},
			{ timeout: 30_000 },
		);
	}

	async cancel(userId: string, jobId: string, version: number) {
		await this.access.assert(userId, "mail", "read");
		const row = await this.db.mailSendJob.updateMany({
			where: { id: jobId, userId, version, status: "PENDING" },
			data: {
				status: "CANCELED",
				version: { increment: 1 },
				leaseId: null,
				leaseUntil: null,
			},
		});
		if (!row.count)
			throw new ConflictException(
				"The send has started or the task changed. Refresh its status.",
			);
		return { canceled: true };
	}

	async bulkAction(
		userId: string,
		bulkId: string,
		version: number,
		action: "pause" | "resume" | "cancel",
	) {
		await this.access.assert(userId, "mail", "read");
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "mailBulkJob" WHERE id = ${bulkId} AND "userId" = ${userId} FOR UPDATE`;
			const bulk = await tx.mailBulkJob.findFirst({
				where: { id: bulkId, userId, version },
			});
			if (!bulk || bulk.status === "CANCELED")
				throw new ConflictException("The bulk task changed.");
			if (action === "pause" && bulk.status !== "ACTIVE")
				throw new ConflictException("Only active tasks can pause.");
			if (action === "resume" && bulk.status !== "PAUSED")
				throw new ConflictException("Only paused tasks can resume.");
			if (action === "resume") {
				if (!mailSendQueueEnabled())
					throw new ForbiddenException("The mail sending queue is disabled.");
				if (
					!(await tx.mailSendJob.count({
						where: { userId, bulkId, status: "PENDING" },
					}))
				)
					throw new ConflictException(
						"This bulk task has no pending messages.",
					);
				await new AccessService(tx as Db).assert(userId, "mail", "send");
			}
			await tx.mailBulkJob.update({
				where: { id: bulkId },
				data: {
					status:
						action === "pause"
							? "PAUSED"
							: action === "cancel"
								? "CANCELED"
								: "ACTIVE",
					version: { increment: 1 },
				},
			});
			if (action === "cancel")
				await tx.mailSendJob.updateMany({
					where: { bulkId, userId, status: "PENDING" },
					data: { status: "CANCELED", version: { increment: 1 } },
				});
			return { updated: true };
		});
	}

	async runDue(now = new Date()) {
		if (!mailSendQueueEnabled()) return 0;
		await this.reconcileReviewed();
		await this.recoverStale(now);
		let processed = 0;
		for (let i = 0; i < 10; i++) {
			const job = await this.claim(now);
			if (!job) break;
			await this.execute(job);
			processed++;
		}
		return processed;
	}

	private async lockDraft(
		tx: Prisma.TransactionClient,
		userId: string,
		input: ScheduleMailInput,
		allowEmptyRecipients = false,
	) {
		await tx.$queryRaw`SELECT id FROM "emailDraft" WHERE id = ${input.draftId} AND "userId" = ${userId} FOR UPDATE`;
		const draft = await tx.emailDraft.findFirst({
			where: { id: input.draftId, userId },
			select: DRAFT_SELECT,
		});
		if (!draft) throw new NotFoundException("Draft not found.");
		await assertMailDraftEditable(tx, draft.id);
		if (draft.status !== "DRAFT" && draft.status !== "FAILED")
			throw new ConflictException("This draft is already sending or sent.");
		if (
			draft.currentAttempt &&
			!["REJECTED", "RELEASED"].includes(draft.currentAttempt.outcome)
		)
			throw new ConflictException(
				"Review the existing send result before scheduling another send.",
			);
		const attachments = draft.attachments
			.map((attachment) => attachment.id)
			.sort();
		if (
			contentVersion(draft) !== input.contentVersion ||
			JSON.stringify(attachments) !==
				JSON.stringify([...input.attachmentIds].sort())
		)
			throw new ConflictException(
				"The draft or attachments changed. Review and schedule again.",
			);
		if (!allowEmptyRecipients) assertOrdinaryMailRecipients(draft);
		return draft;
	}

	private async validateSender(
		tx: Prisma.TransactionClient,
		userId: string,
		draft: DraftRow,
		expectedSender: string,
	) {
		const attachments = await tx.emailDraftAttachment.findMany({
			where: { draftId: draft.id },
			select: {
				filename: true,
				size: true,
				content: true,
				contentId: true,
				sourceMessageId: true,
			},
		});
		await assertMailDraftAttachmentSources(tx, userId, {
			...draft,
			attachments,
		});
		const sender = await mailJobPermissions(tx, userId, draft);
		if (sender.sender.toLowerCase() !== expectedSender.toLowerCase())
			throw new ConflictException(
				"The sending identity changed. Review the actual sender.",
			);
		return sender;
	}

	private async claim(now: Date) {
		return this.db.$transaction(async (tx) => {
			const candidates = await tx.$queryRaw<{ id: string }[]>`
				SELECT job.id FROM "mailSendJob" job
				LEFT JOIN "mailBulkJob" bulk ON job."bulkId" = bulk.id
				WHERE job.status = 'PENDING' AND job."scheduledAt" <= ${now}
				AND (job."bulkId" IS NULL OR (bulk.status = 'ACTIVE' AND (bulk."nextSendAt" IS NULL OR bulk."nextSendAt" <= ${now})))
				ORDER BY job."scheduledAt", job."createdAt", job.id
				LIMIT 1 FOR UPDATE OF job SKIP LOCKED
			`;
			const candidate = candidates[0];
			if (!candidate) return null;
			const job = await tx.mailSendJob.findUniqueOrThrow({
				where: { id: candidate.id },
			});
			if (job.bulkId) {
				const parents = await tx.$queryRaw<
					{ id: string }[]
				>`SELECT id FROM "mailBulkJob" WHERE id = ${job.bulkId} FOR UPDATE SKIP LOCKED`;
				if (!parents.length) return null;
				const bulk = await tx.mailBulkJob.findUniqueOrThrow({
					where: { id: job.bulkId },
				});
				if (
					bulk.status !== "ACTIVE" ||
					(bulk.nextSendAt && bulk.nextSendAt > now)
				)
					return null;
				await tx.mailBulkJob.update({
					where: { id: bulk.id },
					data: {
						nextSendAt: new Date(now.getTime() + bulk.intervalSeconds * 1000),
					},
				});
			}
			return tx.mailSendJob.update({
				where: { id: job.id },
				data: {
					status: "RUNNING",
					leaseId: randomUUID(),
					leaseUntil: new Date(now.getTime() + LEASE_MS),
					version: { increment: 1 },
				},
			});
		});
	}

	private async execute(job: Prisma.MailSendJobGetPayload<object>) {
		try {
			const context = await this.access.requestContext(
				job.userId,
				"mailAutomation.scheduleSend",
				true,
			);
			const send = async () => {
				const draft = await this.db.emailDraft.findFirst({
					where: { id: job.draftId, userId: job.userId },
					select: DRAFT_SELECT,
				});
				if (!draft)
					throw new ForbiddenException("The draft is no longer available.");
				const current = await mailJobPermissions(this.db, job.userId, draft);
				if (
					!isDeepStrictEqual(current.permissions, job.permissions) ||
					current.sender.toLowerCase() !== job.expectedSender.toLowerCase()
				)
					throw new ForbiddenException(
						"The mailbox or permissions changed. Review and schedule again.",
					);
				await this.drafts.send(
					job.draftId,
					job.userId,
					job.contentVersion,
					job.attachmentIds as string[],
					job.expectedSender,
					job.id,
				);
			};
			if (context) await withAccess(context, send);
			else await send();
			await this.finish(job);
		} catch (error) {
			await this.finish(
				job,
				error instanceof ForbiddenException ||
					error instanceof NotFoundException
					? "BLOCKED"
					: "FAILED",
			);
		}
	}

	private async finish(
		job: Prisma.MailSendJobGetPayload<object>,
		fallback: "FAILED" | "BLOCKED" = "FAILED",
	) {
		const draft = await this.db.emailDraft.findUnique({
			where: { id: job.draftId },
			select: {
				status: true,
				currentAttemptId: true,
				currentAttempt: { select: { outcome: true, startedAt: true } },
			},
		});
		const attempt =
			draft?.currentAttempt && draft.currentAttempt.startedAt >= job.createdAt
				? draft.currentAttempt
				: null;
		const status =
			attempt?.outcome === "ACCEPTED"
				? "SENT"
				: attempt &&
						["SUBMITTING", "PARTIAL", "UNKNOWN"].includes(attempt.outcome)
					? "REVIEW"
					: fallback;
		await this.db.$transaction(async (tx) => {
			const changed = await tx.mailSendJob.updateMany({
				where: { id: job.id, status: "RUNNING", leaseId: job.leaseId },
				data: {
					status,
					attemptId: attempt ? (draft?.currentAttemptId ?? null) : null,
					lastError:
						status === "SENT"
							? null
							: status === "REVIEW"
								? "Review the submission result before sending again."
								: status === "BLOCKED"
									? "Mailbox access or sending identity changed."
									: "The message was not sent. Review the draft and send history.",
					leaseId: null,
					leaseUntil: null,
					version: { increment: 1 },
				},
			});
			if (!changed.count || !job.bulkId) return;
			const bulk = await tx.mailBulkJob.findUnique({
				where: { id: job.bulkId },
				select: { stopOnError: true },
			});
			if (
				status === "REVIEW" ||
				status === "BLOCKED" ||
				(status === "FAILED" && bulk?.stopOnError)
			)
				await tx.mailBulkJob.updateMany({
					where: { id: job.bulkId, status: "ACTIVE" },
					data: { status: "PAUSED", version: { increment: 1 } },
				});
			const remaining = await tx.mailSendJob.count({
				where: {
					bulkId: job.bulkId,
					status: { in: ["PENDING", "RUNNING", "REVIEW"] },
				},
			});
			if (!remaining)
				await tx.mailBulkJob.updateMany({
					where: { id: job.bulkId, status: { in: ["ACTIVE", "PAUSED"] } },
					data: { status: "COMPLETE", version: { increment: 1 } },
				});
		});
	}

	private async reconcileReviewed(userId?: string) {
		const rows = await this.db.mailSendJob.findMany({
			where: { status: "REVIEW", ...(userId ? { userId } : {}) },
			select: {
				id: true,
				userId: true,
				bulkId: true,
				attemptId: true,
				createdAt: true,
				version: true,
				draft: {
					select: {
						currentAttempt: {
							select: {
								id: true,
								userId: true,
								outcome: true,
								resolvedAt: true,
								startedAt: true,
							},
						},
					},
				},
			},
			take: 200,
		});
		for (const job of rows) {
			const attempt = job.draft.currentAttempt;
			if (
				!attempt ||
				attempt.userId !== job.userId ||
				attempt.startedAt < job.createdAt ||
				(job.attemptId && job.attemptId !== attempt.id)
			)
				continue;
			const status =
				attempt.outcome === "ACCEPTED"
					? "SENT"
					: attempt.outcome === "RELEASED"
						? "CANCELED"
						: attempt.outcome === "PARTIAL" && attempt.resolvedAt
							? "FAILED"
							: null;
			if (!status) continue;
			await this.db.$transaction(async (tx) => {
				const changed = await tx.mailSendJob.updateMany({
					where: {
						id: job.id,
						userId: job.userId,
						status: "REVIEW",
						version: job.version,
					},
					data: {
						status,
						attemptId: attempt.id,
						lastError:
							status === "FAILED"
								? "Partial delivery was reviewed and resolved. This task will not resend."
								: null,
						version: { increment: 1 },
					},
				});
				if (!changed.count || !job.bulkId) return;
				if (
					!(await tx.mailSendJob.count({
						where: {
							bulkId: job.bulkId,
							status: { in: ["PENDING", "RUNNING", "REVIEW"] },
						},
					}))
				)
					await tx.mailBulkJob.updateMany({
						where: { id: job.bulkId, status: { in: ["ACTIVE", "PAUSED"] } },
						data: { status: "COMPLETE", version: { increment: 1 } },
					});
			});
		}
	}

	private async recoverStale(now: Date) {
		const jobs = await this.db.mailSendJob.findMany({
			where: { status: "RUNNING", leaseUntil: { lt: now } },
			take: 50,
		});
		for (const job of jobs) {
			const draft = await this.db.emailDraft.findUnique({
				where: { id: job.draftId },
				select: {
					status: true,
					currentAttempt: { select: { outcome: true, startedAt: true } },
				},
			});
			const current =
				draft?.currentAttempt &&
				draft.currentAttempt.startedAt >= job.createdAt;
			if (
				!current &&
				draft &&
				(draft.status === "DRAFT" || draft.status === "FAILED")
			) {
				await this.db.mailSendJob.updateMany({
					where: {
						id: job.id,
						status: "RUNNING",
						leaseId: job.leaseId,
						leaseUntil: { lt: now },
					},
					data: {
						status: "PENDING",
						leaseId: null,
						leaseUntil: null,
						version: { increment: 1 },
					},
				});
			} else await this.finish(job);
		}
	}
}
