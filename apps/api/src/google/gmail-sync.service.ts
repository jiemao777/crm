import {
	type Db,
	EmailDirection,
	GoogleSyncStatus,
	type MailboxSyncModel as MailboxSync,
	Prisma,
} from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { isAutomaticMail, mailReturnPath } from "../mail/mail-header-flags";
import {
	MailIngestionService,
	type NormalizedMailMessage,
} from "../mail/mail-ingestion.service";
import { gmailReceivedAt } from "../mail/mail-received-at";
import { safeSyncReason } from "../mail/sync-safety";
import { GmailClient, type GmailMessage } from "./gmail.client";
import { gmailReadReceiptAttachments } from "./gmail-read-receipts";
import {
	gmailSentBackfillCursor,
	gmailSentBackfillRange,
} from "./gmail-sent-backfill";
import { GoogleTokenService } from "./google-token.service";
import {
	type GmailHeader,
	gmailReadReceiptParts,
	header,
	messageReplyReferences,
	normaliseMessageId,
	plainTextBody,
	rootMessageId,
	stripQuotedHistory,
} from "./mime";
import { parseAddress, parseAddressList } from "./participants";
import { SyncStateService } from "./sync-state.service";

const MAX_MESSAGES_PER_TICK = 120;

function decodeCursor(raw: string): {
	historyId: string;
	pageToken?: string;
	mailbox?: string;
	offset?: number;
	historyTypesVersion?: 1 | 2;
	sentBackfill?: z.infer<typeof gmailSentBackfillCursor>;
} {
	const value = raw.startsWith("{") ? JSON.parse(raw) : { historyId: raw };
	if (
		!value ||
		typeof value !== "object" ||
		typeof value.historyId !== "string" ||
		!/^\d+$/.test(value.historyId) ||
		(value.pageToken !== undefined && typeof value.pageToken !== "string") ||
		(value.mailbox !== undefined && typeof value.mailbox !== "string") ||
		(value.historyTypesVersion !== undefined &&
			value.historyTypesVersion !== 1 &&
			value.historyTypesVersion !== 2) ||
		(value.offset !== undefined &&
			(!Number.isSafeInteger(value.offset) || value.offset < 0))
	)
		throw new Error("Invalid sync cursor; continuity requires review.");
	return {
		historyId: value.historyId,
		...(value.pageToken ? { pageToken: value.pageToken } : {}),
		...(value.mailbox ? { mailbox: value.mailbox } : {}),
		...(value.offset ? { offset: value.offset } : {}),
		...(value.historyTypesVersion === 1 || value.historyTypesVersion === 2
			? { historyTypesVersion: value.historyTypesVersion }
			: {}),
		...(value.sentBackfill !== undefined
			? { sentBackfill: gmailSentBackfillCursor.parse(value.sentBackfill) }
			: {}),
	};
}

export type GmailSyncOutcome = {
	source: "gmail";
	userId: string;
	status: "synced" | "skipped" | "reconnect" | "rate-limited" | "failed";
	messagesWritten?: number;
	threadsTouched?: number;
	reason?: string;
};

@Injectable()
export class GmailSyncService {
	private readonly logger = new Logger(GmailSyncService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly gmail: GmailClient,
		private readonly tokens: GoogleTokenService,
		private readonly state: SyncStateService,
		private readonly ingestion: MailIngestionService,
	) {}

	async sync(row: MailboxSync): Promise<GmailSyncOutcome> {
		try {
			return await this.syncMailbox(row);
		} catch (error) {
			const reason = safeSyncReason(error);
			await this.state.markFailed(row.id, reason, row.cursor);
			return { source: "gmail", userId: row.userId, status: "failed", reason };
		}
	}

	async sentBackfillState(userId: string, accountId: string) {
		await requireWorkspaceRole(this.db, userId);
		const account = await this.db.mailboxAccount.findFirst({
			where: { id: accountId, userId, provider: "GMAIL" },
		});
		if (!account) throw new NotFoundException("Gmail邮箱不存在");
		const row = await this.db.mailboxSync.findFirst({
			where: {
				userId,
				mailboxAccountId: accountId,
				OR: [{ source: "gmail" }, { source: { startsWith: "gmail:" } }],
			},
		});
		const pending = row?.cursor
			? decodeCursor(row.cursor).sentBackfill
			: undefined;
		return {
			pending: Boolean(pending),
			connected: Boolean(account.enabled && account.oauthAccountId),
			status: row?.status ?? "IDLE",
			after: pending?.after.toISOString() ?? null,
			before: pending?.before.toISOString() ?? null,
			error: row?.lastError ? safeSyncReason(row.lastError) : null,
		};
	}

	async queueSentBackfill(
		userId: string,
		accountId: string,
		range: z.infer<typeof gmailSentBackfillRange>,
	) {
		const dates = gmailSentBackfillRange.parse(range);
		await requireWorkspaceRole(this.db, userId);
		const account = await this.db.mailboxAccount.findFirst({
			where: { id: accountId, userId, provider: "GMAIL", enabled: true },
		});
		if (!account?.oauthAccountId)
			throw new NotFoundException("Gmail邮箱未连接");
		const row = await this.db.mailboxSync.findFirst({
			where: {
				userId,
				mailboxAccountId: accountId,
				OR: [{ source: "gmail" }, { source: { startsWith: "gmail:" } }],
			},
		});
		if (!row) throw new NotFoundException("邮箱同步尚未初始化");
		const cursor = row.cursor ? decodeCursor(row.cursor) : undefined;
		if (
			row.status === GoogleSyncStatus.RUNNING ||
			cursor?.sentBackfill ||
			cursor?.pageToken ||
			cursor?.offset
		)
			throw new ConflictException("请先完成当前同步或历史回填");
		if (cursor?.mailbox && cursor.mailbox !== account.email)
			throw new ConflictException("邮箱身份已变化，请重新核对连接");
		const token = await this.tokens.accessTokenFor(
			userId,
			"gmail",
			account.oauthAccountId,
		);
		if (token.outcome !== "ok")
			throw new BadRequestException("请重新授权Gmail邮箱");
		const profile = await this.gmail.profile(token.accessToken);
		if (
			profile.outcome !== "ok" ||
			profile.data.emailAddress?.toLowerCase() !==
				account.email.toLowerCase() ||
			!profile.data.historyId ||
			!/^\d+$/.test(profile.data.historyId)
		)
			throw new ConflictException("无法确认邮箱身份和同步位置");
		const update = await this.db.$transaction(async (tx) => {
			await requireWorkspaceRole(tx as Db, userId);
			return tx.mailboxSync.updateMany({
				where: {
					id: row.id,
					userId,
					cursor: row.cursor,
					status: row.status,
					mailboxAccount: {
						userId,
						enabled: true,
						oauthAccountId: account.oauthAccountId,
					},
				},
				data: {
					status: GoogleSyncStatus.IDLE,
					lastError: null,
					retryAfter: null,
					cursor: JSON.stringify({
						historyId: cursor?.historyId ?? profile.data.historyId,
						mailbox: account.email.toLowerCase(),
						historyTypesVersion: 2,
						sentBackfill: dates,
					}),
				},
			});
		});
		if (!update.count)
			throw new ConflictException("邮箱状态已变化，请重新核对");
		return { queued: true, mailboxAccountId: accountId };
	}

	private async syncMailbox(row: MailboxSync): Promise<GmailSyncOutcome> {
		const account = row.mailboxAccountId
			? await this.db.mailboxAccount.findFirst({
					where: {
						id: row.mailboxAccountId,
						userId: row.userId,
						provider: "GMAIL",
					},
				})
			: null;
		if (row.mailboxAccountId && (!account?.enabled || !account.oauthAccountId))
			return {
				source: "gmail",
				userId: row.userId,
				status: "skipped",
				reason: "The selected Gmail account is disconnected.",
			};
		const token = await this.tokens.accessTokenFor(
			row.userId,
			"gmail",
			account?.oauthAccountId ?? undefined,
		);

		if (token.outcome === "not-connected") {
			return {
				source: "gmail",
				userId: row.userId,
				status: "skipped",
				reason: token.reason,
			};
		}

		if (token.outcome === "needs-reconnect") {
			await this.state.markNeedsReconnect(row.id, token.reason, row.cursor);
			return {
				source: "gmail",
				userId: row.userId,
				status: "reconnect",
				reason: token.reason,
			};
		}

		if (!(await this.state.markRunning(row.id, row.cursor)))
			return {
				source: "gmail",
				userId: row.userId,
				status: "skipped",
				reason: "Another sync advanced this cursor.",
			};

		const profile = await this.gmail.profile(token.accessToken);
		if (profile.outcome !== "ok") {
			return this.handleFailure(row, profile, "gmail");
		}

		const mailbox = profile.data.emailAddress?.toLowerCase() ?? null;
		if (account && mailbox !== account.email)
			throw new Error("Mailbox changed; continuity requires review.");
		if (!mailbox) {
			await this.state.markFailed(
				row.id,
				"Gmail returned no mailbox address.",
				row.cursor,
			);
			return {
				source: "gmail",
				userId: row.userId,
				status: "failed",
				reason: "No mailbox address.",
			};
		}

		if (!row.cursor) {
			return this.start(row, profile.data.historyId ?? null, mailbox);
		}

		return this.incremental(row, token.accessToken, mailbox, row.cursor);
	}

	private async start(
		row: MailboxSync,
		historyId: string | null,
		mailbox: string,
	): Promise<GmailSyncOutcome> {
		if (!historyId) {
			await this.state.markFailed(
				row.id,
				"Gmail returned no historyId.",
				row.cursor,
			);
			return {
				source: "gmail",
				userId: row.userId,
				status: "failed",
				reason: "No historyId to start from.",
			};
		}

		await this.state.settle(
			row.id,
			{
				cursor: JSON.stringify({ historyId, mailbox }),
				status: GoogleSyncStatus.IDLE,
			},
			row.cursor,
		);

		this.logger.log({
			message: "Gmail sync started — watching for new mail",
			userId: row.userId,
		});

		return { source: "gmail", userId: row.userId, status: "synced" };
	}

	private async incremental(
		row: MailboxSync,
		accessToken: string,
		mailbox: string,
		startHistoryId: string,
	): Promise<GmailSyncOutcome> {
		const cursor = decodeCursor(startHistoryId);
		if (cursor.sentBackfill)
			return this.sentBackfill(row, accessToken, mailbox, cursor);
		const offset = cursor.historyTypesVersion === 2 ? (cursor.offset ?? 0) : 0;
		if (cursor.mailbox && cursor.mailbox !== mailbox)
			throw new Error("Mailbox changed; continuity requires review.");
		const history = await this.gmail.listHistory(accessToken, {
			startHistoryId: cursor.historyId,
			pageToken:
				cursor.historyTypesVersion === 2 ? cursor.pageToken : undefined,
		});

		if (history.outcome === "cursor-invalid") {
			const reason = safeSyncReason(
				"History expired; continuity requires review.",
			);
			await this.state.markFailed(row.id, reason, row.cursor);
			return { source: "gmail", userId: row.userId, status: "failed", reason };
		}

		if (history.outcome !== "ok") {
			return this.handleFailure(row, history, "gmail");
		}

		const ids = new Set<string>();
		const deleted = new Set<string>();
		for (const entry of history.data.history ?? []) {
			for (const added of [
				...(entry.messagesAdded ?? []),
				...(entry.labelsAdded ?? []),
				...(entry.labelsRemoved ?? []),
			]) {
				if (added.message?.id) {
					ids.add(added.message.id);
					deleted.delete(added.message.id);
				}
			}
			for (const removed of entry.messagesDeleted ?? [])
				if (removed.message?.id) {
					ids.delete(removed.message.id);
					deleted.add(removed.message.id);
				}
		}
		if (deleted.size)
			await this.db.emailMessageSync.updateMany({
				where: {
					userId: row.userId,
					source: row.mailboxAccountId
						? `gmail:${row.mailboxAccountId}`
						: "gmail",
					mailboxAccountId: row.mailboxAccountId,
					providerMessageId: { in: [...deleted] },
					providerDeletedAt: null,
				},
				data: { providerDeletedAt: new Date(), inbox: false, folderId: null },
			});

		if (offset > ids.size)
			throw new Error("History page changed; continuity requires review.");
		const labels = await this.providerLabels(row, accessToken);
		const { written, remaining } = await this.ingest(
			row,
			accessToken,
			mailbox,
			[...ids].slice(offset),
			undefined,
			labels,
		);

		await this.state.settle(
			row.id,
			{
				cursor: JSON.stringify(
					remaining > 0
						? {
								...cursor,
								mailbox,
								historyTypesVersion: 2,
								pageToken:
									cursor.historyTypesVersion === 2
										? cursor.pageToken
										: undefined,
								offset: offset + MAX_MESSAGES_PER_TICK,
							}
						: history.data.nextPageToken
							? {
									historyId: cursor.historyId,
									mailbox,
									pageToken: history.data.nextPageToken,
									historyTypesVersion: 2,
								}
							: {
									historyId: history.data.historyId ?? cursor.historyId,
									mailbox,
									historyTypesVersion: 2,
								},
				),
				status:
					remaining > 0 || history.data.nextPageToken
						? GoogleSyncStatus.RUNNING
						: GoogleSyncStatus.IDLE,
			},
			row.cursor,
		);

		if (written > 0 || remaining > 0) {
			this.logger.log({
				message: "Gmail incremental sync",
				userId: row.userId,
				messagesWritten: written,
				remaining,
			});
		}

		return {
			source: "gmail",
			userId: row.userId,
			status: "synced",
			messagesWritten: written,
		};
	}

	private async sentBackfill(
		row: MailboxSync,
		accessToken: string,
		mailbox: string,
		cursor: ReturnType<typeof decodeCursor>,
	): Promise<GmailSyncOutcome> {
		const backfill = cursor.sentBackfill;
		if (!backfill) throw new Error("Missing sent backfill range");
		await requireWorkspaceRole(this.db, row.userId);
		const page = await this.gmail.listSentMessages(accessToken, backfill);
		if (page.outcome !== "ok") return this.handleFailure(row, page, "gmail");
		const ids = [
			...new Set(
				(page.data.messages ?? []).map((message) => {
					if (!message.id)
						throw new Error(
							"Incomplete history message identity; cursor was not advanced.",
						);
					return message.id;
				}),
			),
		];
		const offset = backfill.offset ?? 0;
		if (offset > ids.length)
			throw new Error("History page changed; continuity requires review.");
		const { written, remaining } = await this.ingest(
			row,
			accessToken,
			mailbox,
			ids.slice(offset),
			backfill,
		);
		const { sentBackfill: _backfill, ...normal } = cursor;
		const next =
			remaining > 0
				? {
						...cursor,
						sentBackfill: {
							...backfill,
							offset: offset + MAX_MESSAGES_PER_TICK,
						},
					}
				: page.data.nextPageToken
					? {
							...cursor,
							sentBackfill: {
								after: backfill.after,
								before: backfill.before,
								pageToken: page.data.nextPageToken,
							},
						}
					: normal;
		await this.state.settle(
			row.id,
			{
				cursor: JSON.stringify(next),
				status:
					remaining > 0 || page.data.nextPageToken
						? GoogleSyncStatus.RUNNING
						: GoogleSyncStatus.IDLE,
			},
			row.cursor,
		);
		return {
			source: "gmail",
			userId: row.userId,
			status: "synced",
			messagesWritten: written,
		};
	}

	private async ingest(
		row: MailboxSync,
		accessToken: string,
		mailbox: string,
		ids: readonly string[],
		historical?: { after: Date; before: Date },
		labels?: Map<string, string> | null,
	): Promise<{ written: number; remaining: number }> {
		if (ids.length === 0) return { written: 0, remaining: 0 };

		const pageBatch = ids.slice(0, MAX_MESSAGES_PER_TICK);
		const batch = pageBatch;
		const remaining = ids.length - pageBatch.length;

		if (batch.length === 0) return { written: 0, remaining };

		const session = await this.ingestion.forMailbox({
			source: "gmail",
			userId: row.userId,
			mailboxAddress: mailbox,
			autoCreate: row.autoCreate,
			mailboxAccountId: row.mailboxAccountId,
			...(historical ? { skipAutomation: true, skipRules: true } : {}),
		});
		let written = 0;
		const folders = new Map<string, string>();

		for (const id of batch) {
			const message = await this.gmail.getMessage(accessToken, id);
			if (message.outcome !== "ok")
				throw new Error("Unavailable message; cursor was not advanced.");
			if (message.data.id !== id)
				throw new Error(
					"Incomplete message identity; cursor was not advanced.",
				);
			if (historical) {
				if (!Array.isArray(message.data.labelIds))
					throw new Error(
						"Incomplete message labels; cursor was not advanced.",
					);
				if (!message.data.labelIds.includes("SENT")) continue;
				const receivedAt = gmailReceivedAt(message.data.internalDate);
				if (!receivedAt)
					throw new Error("Incomplete message date; cursor was not advanced.");
				const timestamp = receivedAt.getTime();
				if (
					timestamp < historical.after.getTime() ||
					timestamp >= historical.before.getTime()
				)
					continue;
			}
			const parsed = this.parse(message.data, mailbox);
			if (!parsed)
				throw new Error("Unparsed message; cursor was not advanced.");
			parsed.attachments = await gmailReadReceiptAttachments(
				this.gmail,
				accessToken,
				id,
				message.data.payload,
			);
			const path = ["TRASH", "SPAM", "SENT"].find((label) =>
				message.data.labelIds?.includes(label),
			);
			if (path && row.mailboxAccountId) {
				let folder = folders.get(path);
				if (!folder) {
					folder = await this.sentFolder(
						row.userId,
						row.mailboxAccountId,
						path,
					);
					folders.set(path, folder);
				}
				parsed.folderId = folder;
				if (path !== "SENT") parsed.inbox = false;
			}
			const stored = await session.ingest(parsed);
			if (labels && row.mailboxAccountId && stored.messageId)
				await this.replaceLabels(
					row,
					stored.messageId,
					(message.data.labelIds ?? []).flatMap((label) => {
						const folder = labels.get(label);
						return folder ? [folder] : [];
					}),
				);
			if (stored.status === "written") written += 1;
		}

		return { written, remaining };
	}

	private async providerLabels(
		row: MailboxSync,
		accessToken: string,
	): Promise<Map<string, string> | null> {
		const accountId = row.mailboxAccountId;
		if (!accountId) return null;
		let listed: Awaited<ReturnType<GmailClient["listLabels"]>>;
		try {
			listed = await this.gmail.listLabels(accessToken);
		} catch {
			listed = {
				outcome: "failed",
				reason: "Label listing failed.",
				retryable: true,
			};
		}
		if (listed.outcome !== "ok" || !Array.isArray(listed.data.labels)) {
			this.logger.warn({
				message: "Gmail labels unavailable; label changes not applied",
				userId: row.userId,
			});
			return null;
		}
		if (
			!(await this.db.mailboxAccount.findFirst({
				where: { id: accountId, userId: row.userId, enabled: true },
				select: { id: true },
			}))
		)
			return null;
		const visible = listed.data.labels.flatMap((label) =>
			label.type === "user" &&
			label.id &&
			label.name?.trim() &&
			label.labelListVisibility !== "labelHide"
				? [{ id: label.id, name: label.name.trim() }]
				: [],
		);
		await this.db.mailboxAccountFolder.deleteMany({
			where: {
				mailboxAccountId: accountId,
				providerId: { notIn: visible.map((label) => label.id) },
				NOT: { providerId: null },
			},
		});
		const folders = new Map<string, string>();
		for (const label of visible) {
			const folder = await this.db.mailboxAccountFolder.upsert({
				where: {
					mailboxAccountId_providerId: {
						mailboxAccountId: accountId,
						providerId: label.id,
					},
				},
				create: {
					mailboxAccountId: accountId,
					providerId: label.id,
					name: label.name,
					path: `label:${label.id}`,
					kind: "OTHER",
				},
				update: { name: label.name },
				select: { id: true },
			});
			folders.set(label.id, folder.id);
		}
		return folders;
	}

	private async replaceLabels(
		row: MailboxSync,
		messageId: string,
		folderIds: string[],
	): Promise<void> {
		const copy = await this.db.emailMessageSync.findFirst({
			where: {
				messageId,
				userId: row.userId,
				mailboxAccountId: row.mailboxAccountId,
				source: `gmail:${row.mailboxAccountId}`,
			},
			select: { id: true },
		});
		if (!copy) return;
		await this.db.$transaction([
			this.db.emailMessageSyncLabel.deleteMany({
				where: { syncId: copy.id, folderId: { notIn: folderIds } },
			}),
			this.db.emailMessageSyncLabel.createMany({
				data: folderIds.map((folderId) => ({ syncId: copy.id, folderId })),
				skipDuplicates: true,
			}),
		]);
	}

	private async sentFolder(
		userId: string,
		accountId: string,
		path = "SENT",
	): Promise<string> {
		const kind = path === "SENT" ? "SENT" : "OTHER";
		if (
			!(await this.db.mailboxAccount.findFirst({
				where: { id: accountId, userId, enabled: true },
				select: { id: true },
			}))
		)
			throw new Error("Selected mailbox is unavailable");
		const existing = await this.db.mailboxAccountFolder.findFirst({
			where: { mailboxAccountId: accountId, path },
			select: { id: true, kind: true },
		});
		if (existing) {
			if (existing.kind !== kind)
				await this.db.mailboxAccountFolder.update({
					where: { id: existing.id },
					data: { kind },
				});
			return existing.id;
		}
		try {
			return (
				await this.db.mailboxAccountFolder.create({
					data: { mailboxAccountId: accountId, path, kind },
					select: { id: true },
				})
			).id;
		} catch (error) {
			if (
				!(error instanceof Prisma.PrismaClientKnownRequestError) ||
				error.code !== "P2002"
			)
				throw error;
			const current = await this.db.mailboxAccountFolder.findFirst({
				where: {
					mailboxAccountId: accountId,
					path,
					mailboxAccount: { userId, enabled: true },
				},
				select: { id: true, kind: true },
			});
			if (!current) throw error;
			if (current.kind !== kind)
				await this.db.mailboxAccountFolder.update({
					where: { id: current.id },
					data: { kind },
				});
			return current.id;
		}
	}

	private parse(
		message: GmailMessage,
		mailbox: string,
	): NormalizedMailMessage | null {
		const headers = message.payload?.headers;

		const rawMessageId = header(headers, "message-id");
		if (!rawMessageId) return null;

		const from = parseAddress(header(headers, "from") ?? "");
		if (!from) return null;

		const sentAt = this.sentAt(message, headers);
		if (!sentAt) return null;

		const rootId = rootMessageId(headers) ?? normaliseMessageId(rawMessageId);

		const to = parseAddressList(header(headers, "to")).map((person) => ({
			email: person.email,
			name: person.name,
			kind: "to" as const,
		}));

		const cc = parseAddressList(header(headers, "cc")).map((person) => ({
			email: person.email,
			name: person.name,
			kind: "cc" as const,
		}));

		const body = stripQuotedHistory(plainTextBody(message.payload));

		return {
			rfcMessageId: normaliseMessageId(rawMessageId),
			originalRfcMessageId: rawMessageId.trim() || null,
			inReplyTo: header(headers, "in-reply-to")
				? normaliseMessageId(header(headers, "in-reply-to") ?? "")
				: null,
			rootMessageId: rootId,
			replyReferences: messageReplyReferences(
				header(headers, "references"),
				header(headers, "in-reply-to"),
			),
			subject: header(headers, "subject"),
			from,
			recipients: [...to, ...cc],
			replyTo: parseAddressList(header(headers, "reply-to")),
			returnPath: mailReturnPath(header(headers, "return-path")),
			autoResponse: isAutomaticMail(
				header(headers, "auto-submitted"),
				header(headers, "precedence"),
			),
			body,
			bodyHtml: null,
			sentAt,
			receivedAt: gmailReceivedAt(message.internalDate),
			direction:
				message.labelIds?.includes("SENT") || from.email === mailbox
					? EmailDirection.OUTBOUND
					: EmailDirection.INBOUND,
			providerMessageId: message.id ?? null,
			gmailSent: message.labelIds?.includes("SENT") === true,
			folderId: null,
			inbox: (message.labelIds ?? []).includes("INBOX"),
			isRead: !(message.labelIds ?? []).includes("UNREAD"),
			starred: (message.labelIds ?? []).includes("STARRED"),
			attachments: gmailReadReceiptParts(message.payload),
		};
	}

	private sentAt(
		message: GmailMessage,
		headers: readonly GmailHeader[] | undefined,
	): Date | null {
		if (message.internalDate) {
			const at = new Date(Number(message.internalDate));
			if (!Number.isNaN(at.getTime())) return at;
		}

		const raw = header(headers, "date");
		if (!raw) return null;

		const at = new Date(raw);
		return Number.isNaN(at.getTime()) ? null : at;
	}

	private async handleFailure(
		row: MailboxSync,
		result: { outcome: string; reason: string; retryAfterMs?: number },
		source: "gmail",
	): Promise<GmailSyncOutcome> {
		if (result.outcome === "unauthorized") {
			await this.state.markNeedsReconnect(row.id, result.reason, row.cursor);
			return {
				source,
				userId: row.userId,
				status: "reconnect",
				reason: result.reason,
			};
		}

		if (result.outcome === "rate-limited") {
			await this.state.markRateLimited(
				row.id,
				result.retryAfterMs ?? 60_000,
				row.cursor,
			);
			return {
				source,
				userId: row.userId,
				status: "rate-limited",
				reason: result.reason,
			};
		}

		await this.state.markFailed(row.id, result.reason, row.cursor);
		return {
			source,
			userId: row.userId,
			status: "failed",
			reason: result.reason,
		};
	}
}
