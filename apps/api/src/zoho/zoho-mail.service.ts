import { setTimeout as delay } from "node:timers/promises";
import {
	type Db,
	EmailDirection,
	GoogleSyncStatus,
	type MailboxAccountFolderModel,
	type MailboxAccountModel,
	type ZohoMailboxModel as ZohoMailbox,
	type ZohoMailboxFolderModel as ZohoMailboxFolder,
} from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { type FetchMessageObject, ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import {
	messageReplyReferences,
	normaliseMessageId,
	stripQuotedHistory,
} from "../google/mime";
import type { Participant } from "../google/participants";
import {
	IMAP_GREETING_TIMEOUT_MS,
	imapTransientConnectionReason,
} from "../mail/imap-connection";
import { isAutomaticMail, mailReturnPath } from "../mail/mail-header-flags";
import {
	type MailboxIngestionSession,
	MailIngestionService,
	type NormalizedMailMessage,
} from "../mail/mail-ingestion.service";
import { mailReceivedAt } from "../mail/mail-received-at";
import {
	type ImapVerificationStage,
	imapVerificationError,
} from "./imap-verification-error";
import { ZohoCredentialsService } from "./zoho-credentials.service";

const MAX_MESSAGES_PER_TICK = 80;
const MAX_MISSING_COPIES_PER_TICK = 200;
const CONNECTION_TIMEOUT_MS = 20_000;
const CONNECT_RETRY_DELAY_MS = 1_000;
const SOCKET_TIMEOUT_MS = 120_000;
const MAX_LITERAL_SIZE = 50 * 1024 * 1024;
const SOURCE_CHUNK_BYTES = 2 * 1024 * 1024;
const PREFIX_BATCH_SIZE = 4;
const HISTORY_BATCH_SIZE = 1;
const UNPARSED_SKIP_NOTE =
	"Unparsed IMAP message skipped during history backfill.";
const LOW_PRIORITY_FOLDER =
	/(?:^|\/)(?:垃圾邮件|垃圾箱|已删除(?:邮件)?|trash|deleted(?: items| messages)?|junk(?:[ -]?e-?mail)?|spam)$/i;
const MAX_BODY_LENGTH = 1_000_000;
const MAX_HTML_LENGTH = 500_000;
const RETRY_DELAY_MS = 60_000;
const STALE_SYNC_MS = 15 * 60_000;
const SLOW_SYNC_MS = 30_000;

type SyncStep =
	| "connect"
	| "open"
	| "listCopies"
	| "listUids"
	| "findDuplicate"
	| "searchNew"
	| "fetch"
	| "saveCursor"
	| "complete";

type SyncTrace = {
	folder: string | null;
	step: SyncStep;
	stepAt: number;
	startedAt: number;
	folders: { folder: string; ms: number; written: number }[];
};

function traceStep(trace: SyncTrace | undefined, step: SyncStep) {
	if (!trace) return;
	trace.step = step;
	trace.stepAt = Date.now();
}

type SyncFolder = ZohoMailboxFolder & {
	initialInboxThroughUid?: number | null;
};
type ZohoMailboxWithFolders = ZohoMailbox & { folders: SyncFolder[] };

type FolderSnapshot = {
	uidValidity: string;
	lastUid: number;
};

type ParsedMessage = Omit<
	NormalizedMailMessage,
	"direction" | "providerMessageId" | "folderId"
> & { zohoMessageId: string };

type MessageFlags = {
	seen: boolean;
	flagged: boolean;
};

type IngestBatchOptions = {
	batchSize?: number;
	skipUnparsedAccountId?: string;
};

function folderSyncPriority(
	folder: Pick<ZohoMailboxFolder, "kind" | "path">,
): number {
	if (folder.kind === "INBOX") return 0;
	if (folder.kind === "SENT") return 1;
	return LOW_PRIORITY_FOLDER.test(folder.path.trim()) ? 3 : 2;
}

async function* fetchMailPrefixes(
	client: ImapFlow,
	ids: number[],
	batchSize = PREFIX_BATCH_SIZE,
) {
	for (let offset = 0; offset < ids.length; offset += batchSize) {
		const prefixes: FetchMessageObject[] = [];
		const group = ids.slice(offset, offset + batchSize);
		for await (const message of client.fetch(
			group,
			{
				uid: true,
				flags: true,
				internalDate: true,
				size: true,
				source: { maxLength: SOURCE_CHUNK_BYTES },
			},
			{ uid: true },
		)) {
			prefixes.push(message);
		}
		yield* prefixes;
	}
}

async function completeMailSource(
	client: ImapFlow,
	uid: number,
	prefix: Buffer,
	size: number,
) {
	if (prefix.length > size)
		throw new Error("Incomplete message source; cursor was not advanced.");
	if (prefix.length === size) return prefix;
	const source = Buffer.allocUnsafe(size);
	prefix.copy(source, 0);
	let offset = prefix.length;
	while (offset < size) {
		const maxLength = Math.min(SOURCE_CHUNK_BYTES, size - offset);
		const part = await client.fetchOne(
			uid,
			{ source: { start: offset, maxLength } },
			{ uid: true },
		);
		if (!part || part.uid !== uid || part.source?.length !== maxLength)
			throw new Error("Incomplete message source; cursor was not advanced.");
		part.source.copy(source, offset);
		offset += maxLength;
	}
	if (offset !== size)
		throw new Error("Incomplete message source; cursor was not advanced.");
	return source;
}

export type ZohoSyncOutcome = {
	userId: string;
	status: "synced" | "skipped" | "reconnect" | "failed";
	messagesWritten?: number;
	reason?: string;
};

@Injectable()
export class ZohoMailService {
	private readonly logger = new Logger(ZohoMailService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly credentials: ZohoCredentialsService,
		private readonly ingestion: MailIngestionService,
	) {}

	async verify(input: {
		email: string;
		host: string;
		password: string;
		port?: number;
		secure?: boolean;
	}): Promise<{
		folders: {
			kind: "INBOX" | "SENT" | "OTHER";
			path: string;
			snapshot: FolderSnapshot;
		}[];
	}> {
		const client = this.client(input);
		let stage: ImapVerificationStage = "connect";
		try {
			await client.connect();
			stage = "list";
			const folders = (await client.list()).filter(
				(folder) =>
					!Array.from(folder.flags ?? []).some(
						(flag) => flag.toLowerCase() === "\\noselect",
					),
			);
			const inbox = folders.find(
				(folder) =>
					folder.specialUse?.toLowerCase() === "\\inbox" ||
					folder.path.toLowerCase() === "inbox",
			);
			const sent =
				folders.find(
					(folder) => folder.specialUse?.toLowerCase() === "\\sent",
				) ??
				folders.find((folder) =>
					/^(sent(?: items| mail| messages)?|outbox|已发送(?:邮件)?)$/i.test(
						folder.path,
					),
				);
			if (!inbox)
				throw new BadRequestException(
					"IMAP 未返回收件箱，请检查邮箱文件夹设置及访问权限。",
				);
			if (!sent)
				throw new BadRequestException(
					"IMAP 未返回已发送文件夹，请检查邮箱文件夹设置及访问权限。",
				);
			stage = "open";

			const synced: {
				kind: "INBOX" | "SENT" | "OTHER";
				path: string;
				snapshot: FolderSnapshot;
			}[] = [];

			for (const folder of folders) {
				const special = folder.specialUse?.toLowerCase() ?? "";
				if (
					isVirtualOrDraftFolder(folder.path, special) ||
					folder.path === inbox.path ||
					folder.path === sent.path
				) {
					continue;
				}
				const mailbox = await client.mailboxOpen(folder.path, {
					readOnly: true,
				});
				synced.push({
					kind: "OTHER",
					path: folder.path,
					snapshot: await resolveFolderSnapshot(client, mailbox),
				});
			}

			const inboxMailbox = await client.mailboxOpen(inbox.path, {
				readOnly: true,
			});
			const inboxSnapshot = await resolveFolderSnapshot(client, inboxMailbox);
			const sentMailbox = await client.mailboxOpen(sent.path, {
				readOnly: true,
			});
			const sentSnapshot = await resolveFolderSnapshot(client, sentMailbox);

			return {
				folders: [
					{
						kind: "INBOX",
						path: inbox.path,
						snapshot: inboxSnapshot,
					},
					{ kind: "SENT", path: sent.path, snapshot: sentSnapshot },
					...synced,
				],
			};
		} catch (error) {
			throw imapVerificationError(error, stage);
		} finally {
			await close(client);
		}
	}

	async syncAccount(
		account: MailboxAccountModel & { folders: MailboxAccountFolderModel[] },
	): Promise<ZohoSyncOutcome> {
		if (
			!account.enabled ||
			account.provider === "GMAIL" ||
			!account.imapHost ||
			!account.encryptedPassword
		)
			return {
				userId: account.userId,
				status: "skipped",
				reason: "This mailbox account is not connected.",
			};
		const row: ZohoMailboxWithFolders = {
			...account,
			host: account.imapHost,
			port: account.imapPort,
			secure: account.imapSecure,
			encryptedPassword: account.encryptedPassword,
			folders: account.folders.map((folder) => ({
				...folder,
				mailboxId: account.id,
			})),
		};
		const outcome = await this.sync(row, account.id);
		if (
			outcome.status === "synced" &&
			row.folders.some((folder) => folder.initialInboxThroughUid != null)
		)
			this.startInitialInboxSync(account.id, account.userId);
		return outcome;
	}

	startInitialInboxSync(accountId: string, userId: string) {
		setImmediate(() => {
			void withAccess(null, async () => {
				const account = await this.db.mailboxAccount.findFirst({
					where: {
						id: accountId,
						userId,
						enabled: true,
						user: {
							disabledAt: null,
							members: { some: { organizationId: WORKSPACE_ID } },
						},
						status: GoogleSyncStatus.IDLE,
						folders: { some: { initialInboxThroughUid: { not: null } } },
					},
					include: { folders: true },
				});
				if (account) await this.syncAccount(account);
			}).catch(() => this.logger.warn("Initial inbox sync could not start"));
		});
	}

	async sync(
		row: ZohoMailboxWithFolders,
		mailboxAccountId?: string,
	): Promise<ZohoSyncOutcome> {
		let copyAccountId = mailboxAccountId;
		if (!mailboxAccountId) {
			const account = await this.db.mailboxAccount.findUnique({
				where: { legacyZohoMailboxId: row.id },
				select: { id: true, enabled: true },
			});
			if (account && !account.enabled)
				return {
					userId: row.userId,
					status: "skipped",
					reason: "This mailbox account is disabled.",
				};
			copyAccountId = account?.id;
		}
		if (!this.credentials.isConfigured()) {
			return {
				userId: row.userId,
				status: "skipped",
				reason: "Zoho Mail encryption is not configured.",
			};
		}

		const claim = {
			where: {
				id: row.id,
				OR: [
					{ status: { not: GoogleSyncStatus.RUNNING } },
					{
						status: GoogleSyncStatus.RUNNING,
						updatedAt: { lt: new Date(Date.now() - STALE_SYNC_MS) },
					},
				],
			},
			data: { status: GoogleSyncStatus.RUNNING, lastError: null },
		};
		const claimed = mailboxAccountId
			? await this.db.mailboxAccount.updateMany({
					...claim,
					where: { ...claim.where, userId: row.userId, enabled: true },
				})
			: await this.db.zohoMailbox.updateMany(claim);
		if (claimed.count === 0) {
			return {
				userId: row.userId,
				status: "skipped",
				reason: "A Zoho Mail sync is already running.",
			};
		}

		let client: ImapFlow | null = null;
		const now = Date.now();
		const trace: SyncTrace = {
			folder: null,
			step: "connect",
			stepAt: now,
			startedAt: now,
			folders: [],
		};

		try {
			const password = this.credentials.decrypt(row.encryptedPassword);
			const input = {
				email: row.email,
				host: row.host,
				port: row.port,
				secure: row.secure,
				password,
			};
			client = this.client(input);
			try {
				await client.connect();
			} catch (error) {
				if (
					isAuthenticationFailure(error) ||
					!imapTransientConnectionReason(errorCode(error))
				) {
					throw error;
				}
				client.close();
				client = null;
				await delay(CONNECT_RETRY_DELAY_MS);
				traceStep(trace, "connect");
				client = this.client(input);
				await client.connect();
			}
			const session = await this.ingestion.forMailbox({
				source: "zoho",
				userId: row.userId,
				mailboxAddress: row.email.toLowerCase(),
				autoCreate: row.autoCreate,
				mailboxAccountId: copyAccountId,
				legacyFolderIds: !mailboxAccountId,
			});
			let messagesWritten = 0;

			const folders = [...row.folders].sort(
				(left, right) => folderSyncPriority(left) - folderSyncPriority(right),
			);
			for (const folder of folders) {
				const folderStartedAt = Date.now();
				trace.folder = folder.path;
				const written = await this.syncFolder(
					client,
					row,
					folder,
					session,
					mailboxAccountId,
					copyAccountId,
					trace,
				);
				messagesWritten += written;
				if (mailboxAccountId && folder.initialInboxThroughUid != null) {
					messagesWritten += await this.syncFolderHistory(
						client,
						row,
						folder,
						mailboxAccountId,
						folder.initialInboxThroughUid,
						trace,
					);
				}
				trace.folders.push({
					folder: folder.path,
					ms: Date.now() - folderStartedAt,
					written,
				});
			}
			trace.folder = null;
			traceStep(trace, "complete");

			const completed = {
				where: { id: row.id },
				data: {
					status: GoogleSyncStatus.IDLE,
					lastSyncedAt: new Date(),
					lastError: null,
					retryAfter: null,
				},
			};
			if (mailboxAccountId) await this.db.mailboxAccount.update(completed);
			else await this.db.zohoMailbox.update(completed);
			if (!mailboxAccountId && copyAccountId)
				await this.db.mailboxAccount.updateMany({
					where: { id: copyAccountId },
					data: completed.data,
				});

			if (messagesWritten > 0) {
				this.logger.log({
					message: "Zoho IMAP sync",
					userId: row.userId,
					messagesWritten,
				});
			}
			const totalMs = Date.now() - trace.startedAt;
			if (totalMs >= SLOW_SYNC_MS) {
				this.logger.warn({
					message: "Zoho IMAP sync slow",
					userId: row.userId,
					totalMs,
					folders: trace.folders,
				});
			}

			return { userId: row.userId, status: "synced", messagesWritten };
		} catch (error) {
			const result = await this.handleFailure(
				row,
				error,
				mailboxAccountId,
				trace,
			);
			if (!mailboxAccountId && copyAccountId) {
				const failed = await this.db.zohoMailbox.findUnique({
					where: { id: row.id },
					select: { status: true, lastError: true, retryAfter: true },
				});
				if (failed)
					await this.db.mailboxAccount.updateMany({
						where: { id: copyAccountId },
						data: failed,
					});
			}
			return result;
		} finally {
			if (client) await close(client);
		}
	}

	private async syncFolder(
		client: ImapFlow,
		row: ZohoMailbox,
		folder: ZohoMailboxFolder,
		session: MailboxIngestionSession,
		mailboxAccountId?: string,
		legacyCopyAccountId?: string,
		trace?: SyncTrace,
	): Promise<number> {
		traceStep(trace, "open");
		const mailbox = await client.mailboxOpen(folder.path, { readOnly: true });
		const uidValidity = mailbox.uidValidity.toString();
		if (
			folder.uidValidity &&
			folder.uidValidity !== uidValidity &&
			folder.lastUid !== null
		)
			throw new Error("UIDVALIDITY changed; continuity requires review.");
		if (folder.uidValidity !== uidValidity || folder.lastUid === null) {
			const snapshot = await resolveFolderSnapshot(client, mailbox);
			const needsInitialBackfill =
				Boolean(mailboxAccountId) &&
				folder.lastUid === null &&
				snapshot.lastUid > 0;
			if (mailboxAccountId) {
				await this.db.mailboxAccountFolder.update({
					where: { id: folder.id },
					data: {
						uidValidity: snapshot.uidValidity,
						lastUid: snapshot.lastUid,
						...(needsInitialBackfill
							? { initialInboxThroughUid: snapshot.lastUid }
							: {}),
					},
				});
				if (needsInitialBackfill) {
					(folder as SyncFolder).uidValidity = snapshot.uidValidity;
					(folder as SyncFolder).lastUid = snapshot.lastUid;
					(folder as SyncFolder).initialInboxThroughUid = snapshot.lastUid;
				}
			} else {
				await this.db.zohoMailboxFolder.update({
					where: { id: folder.id },
					data: {
						uidValidity: snapshot.uidValidity,
						lastUid: snapshot.lastUid,
					},
				});
			}
			return 0;
		}

		const copyAccountId = mailboxAccountId ?? legacyCopyAccountId;
		if (copyAccountId)
			await this.reconcileFolder(
				client,
				row,
				folder,
				copyAccountId,
				!mailboxAccountId,
				trace,
			);
		traceStep(trace, "searchNew");
		const ids = await this.messageIds(client, folder.lastUid);
		const batch = ids.slice(0, MAX_MESSAGES_PER_TICK);
		if (!batch.length) return 0;
		const written = await this.ingestBatch(
			client,
			row,
			folder,
			session,
			batch,
			trace,
		);
		traceStep(trace, "saveCursor");
		const progress = {
			where: {
				id: folder.id,
				uidValidity: folder.uidValidity,
				lastUid: folder.lastUid,
			},
			data: { uidValidity, lastUid: Math.max(...batch) },
		};
		if (mailboxAccountId)
			await this.db.mailboxAccountFolder.updateMany(progress);
		else await this.db.zohoMailboxFolder.updateMany(progress);
		return written;
	}

	private async syncFolderHistory(
		client: ImapFlow,
		row: ZohoMailbox,
		folder: SyncFolder,
		accountId: string,
		throughUid: number,
		trace: SyncTrace,
	) {
		traceStep(trace, "searchNew");
		const listed = await client.search(
			{ uid: `1:${throughUid}` },
			{ uid: true },
		);
		if (!Array.isArray(listed)) throw new Error("IMAP history search failed.");
		const ids = listed.filter((id) => id <= throughUid).sort((a, b) => b - a);
		const batch = ids.slice(0, MAX_MESSAGES_PER_TICK);
		const session = await this.ingestion.forMailbox({
			source: "zoho",
			userId: row.userId,
			mailboxAccountId: accountId,
			mailboxAddress: row.email.toLowerCase(),
			autoCreate: false,
			skipAutomation: true,
			skipRules: true,
			createActivity: false,
		});
		let written = 0;
		let cursor: number | null = throughUid;
		if (!batch.length) {
			await this.db.mailboxAccountFolder.updateMany({
				where: {
					id: folder.id,
					mailboxAccountId: accountId,
					uidValidity: folder.uidValidity,
					initialInboxThroughUid: throughUid,
				},
				data: { initialInboxThroughUid: null },
			});
			folder.initialInboxThroughUid = null;
			return 0;
		}
		for (let offset = 0; offset < batch.length; offset += HISTORY_BATCH_SIZE) {
			const chunk = batch.slice(offset, offset + HISTORY_BATCH_SIZE);
			written += await this.ingestBatch(
				client,
				row,
				folder,
				session,
				chunk,
				trace,
				{
					batchSize: HISTORY_BATCH_SIZE,
					skipUnparsedAccountId: accountId,
				},
			);
			const nextCursor =
				ids.length > offset + chunk.length ? Math.min(...chunk) - 1 : null;
			await this.db.mailboxAccountFolder.updateMany({
				where: {
					id: folder.id,
					mailboxAccountId: accountId,
					uidValidity: folder.uidValidity,
					initialInboxThroughUid: cursor,
				},
				data: { initialInboxThroughUid: nextCursor },
			});
			cursor = nextCursor;
			folder.initialInboxThroughUid = nextCursor;
		}
		return written;
	}

	private async ingestBatch(
		client: ImapFlow,
		row: ZohoMailbox,
		folder: ZohoMailboxFolder,
		session: MailboxIngestionSession,
		batch: number[],
		trace?: SyncTrace,
		options?: IngestBatchOptions,
	) {
		const pending = new Set(batch);
		const received = new Set<number>();
		let written = 0;

		traceStep(trace, "fetch");
		for await (const message of fetchMailPrefixes(
			client,
			batch,
			options?.batchSize,
		)) {
			if (!pending.has(message.uid) || received.has(message.uid))
				throw new Error(
					"Incomplete or inconsistent message batch; cursor was not advanced.",
				);
			received.add(message.uid);
			if (!message.source)
				throw new Error("Missing source; cursor was not advanced.");
			if (
				typeof message.size !== "number" ||
				!Number.isSafeInteger(message.size) ||
				message.size < 0 ||
				message.size > MAX_LITERAL_SIZE ||
				message.source.length !== Math.min(SOURCE_CHUNK_BYTES, message.size)
			) {
				this.logger.warn({
					message:
						"Zoho IMAP incomplete message source blocked cursor advancement",
					userId: row.userId,
					folder: folder.kind,
					uid: message.uid,
					expectedBytes: message.size,
					receivedBytes: message.source.length,
				});
				throw new Error("Incomplete message source; cursor was not advanced.");
			}

			let parsed: ParsedMessage | null;
			const source = await completeMailSource(
				client,
				message.uid,
				message.source,
				message.size,
			);
			try {
				parsed = await this.parse(source, message.uid, {
					seen: message.flags?.has("\\Seen") ?? false,
					flagged: message.flags?.has("\\Flagged") ?? false,
				});
			} catch (error) {
				if (options?.skipUnparsedAccountId) {
					await this.skipUnparsedMessage(
						row,
						folder,
						message.uid,
						options.skipUnparsedAccountId,
						error,
					);
					continue;
				}
				this.logger.warn({
					message: "Zoho IMAP message could not be parsed",
					reason: "unparsed_message",
					userId: row.userId,
					folder: folder.path,
					uid: message.uid,
					errorName:
						error instanceof Error ? error.constructor.name : typeof error,
				});
				throw new Error("Unparsed message; cursor was not advanced.");
			}
			if (!parsed) {
				if (options?.skipUnparsedAccountId) {
					await this.skipUnparsedMessage(
						row,
						folder,
						message.uid,
						options.skipUnparsedAccountId,
					);
					continue;
				}
				throw new Error("Unparsed message; cursor was not advanced.");
			}
			const stored = await session.ingest({
				...parsed,
				zohoSent: folder.kind === "SENT",
				receivedAt: mailReceivedAt(
					message.internalDate instanceof Date ? message.internalDate : null,
				),
				direction:
					folder.kind === "SENT" ||
					parsed.from.email === row.email.toLowerCase()
						? EmailDirection.OUTBOUND
						: EmailDirection.INBOUND,
				providerMessageId: parsed.zohoMessageId,
				folderId: folder.id,
			});
			if (stored.status === "written") written += 1;
		}

		if (batch.some((id) => !received.has(id)))
			throw new Error("Incomplete message batch; cursor was not advanced.");
		return written;
	}

	private async skipUnparsedMessage(
		row: ZohoMailbox,
		folder: ZohoMailboxFolder,
		uid: number,
		mailboxAccountId: string,
		error?: unknown,
	) {
		this.logger.warn({
			message: "Zoho IMAP unparsed message skipped",
			reason: "unparsed_message",
			userId: row.userId,
			folder: folder.path,
			uid,
			...(error
				? {
						errorName:
							error instanceof Error ? error.constructor.name : typeof error,
					}
				: {}),
		});
		try {
			await this.db.mailIngestSkip.createMany({
				data: [
					{
						mailboxAccountId,
						identityKey: `unparsed:${folder.id}:${uid}`,
						providerMessageId: String(uid),
						createdByUserId: row.userId,
						note: UNPARSED_SKIP_NOTE,
					},
				],
				skipDuplicates: true,
			});
		} catch (recordError) {
			this.logger.warn({
				message: "Zoho IMAP unparsed message skip could not be recorded",
				reason: "unparsed_message",
				userId: row.userId,
				folder: folder.path,
				uid,
				errorName:
					recordError instanceof Error
						? recordError.constructor.name
						: typeof recordError,
			});
		}
	}

	private async reconcileFolder(
		client: ImapFlow,
		row: ZohoMailbox,
		folder: ZohoMailboxFolder,
		mailboxAccountId: string,
		legacyFolder = false,
		trace?: SyncTrace,
	): Promise<void> {
		const lastUid = folder.lastUid;
		if (lastUid === null || lastUid < 1) return;
		traceStep(trace, "listCopies");
		const source = `zoho:${mailboxAccountId}:${folder.id}`;
		const copies = await this.db.emailMessageSync.findMany({
			where: {
				userId: row.userId,
				mailboxAccountId,
				folderId: legacyFolder ? null : folder.id,
				source,
				providerDeletedAt: null,
				providerMessageId: { not: null },
			},
			select: {
				id: true,
				providerMessageId: true,
				providerMissingAt: true,
				message: {
					select: {
						rfcMessageId: true,
						originalRfcMessageId: true,
						sentAt: true,
					},
				},
			},
		});
		const tracked = copies.flatMap((copy) => {
			const uid = Number(copy.providerMessageId);
			return Number.isSafeInteger(uid) && uid > 0 && uid <= lastUid
				? [{ ...copy, uid }]
				: [];
		});
		if (!tracked.length) return;
		traceStep(trace, "listUids");
		const listed = await client.search({ uid: `1:${lastUid}` }, { uid: true });
		if (listed === false || !Array.isArray(listed)) {
			this.logger.warn({
				message:
					"Zoho IMAP folder listing unavailable; deletions not reconciled",
				userId: row.userId,
				folder: folder.kind,
			});
			return;
		}
		const present = new Set(listed);
		const occupied = new Set(tracked.map((copy) => copy.uid));
		const reusedHeaderIds = new Set(
			tracked.flatMap(({ message }) => {
				const original = message.originalRfcMessageId
					? normaliseMessageId(message.originalRfcMessageId)
					: null;
				return original && original !== message.rfcMessageId ? [original] : [];
			}),
		);
		const now = new Date();
		const returned = tracked.filter(
			(copy) => copy.providerMissingAt && present.has(copy.uid),
		);
		if (returned.length)
			await this.db.emailMessageSync.updateMany({
				where: {
					id: { in: returned.map((copy) => copy.id) },
					providerDeletedAt: null,
				},
				data: { providerMissingAt: null },
			});
		const missing = tracked
			.filter((copy) => !present.has(copy.uid))
			.slice(0, MAX_MISSING_COPIES_PER_TICK);
		const pending = missing.filter((copy) => !copy.providerMissingAt);
		if (pending.length)
			await this.db.emailMessageSync.updateMany({
				where: {
					id: { in: pending.map((copy) => copy.id) },
					providerDeletedAt: null,
					providerMissingAt: null,
				},
				data: { providerMissingAt: now },
			});
		for (const copy of missing.filter((entry) => entry.providerMissingAt)) {
			traceStep(trace, "findDuplicate");
			const headerId = (
				copy.message.originalRfcMessageId ?? copy.message.rfcMessageId
			).replace(/^<|>$/g, "");
			const duplicates = await client.search(
				{ header: { "message-id": headerId } },
				{ uid: true },
			);
			if (duplicates === false || !Array.isArray(duplicates)) continue;
			const candidates = duplicates
				.filter(
					(uid) => !occupied.has(uid) && uid <= lastUid && present.has(uid),
				)
				.sort((left, right) => right - left);
			let replacement = candidates[0];
			if (replacement && reusedHeaderIds.has(normaliseMessageId(headerId))) {
				const envelopes = await client.fetchAll(
					candidates,
					{ envelope: true },
					{ uid: true },
				);
				replacement = envelopes.find(
					(entry) =>
						normaliseMessageId(entry.envelope?.messageId ?? "") ===
							normaliseMessageId(headerId) &&
						entry.envelope?.date?.getTime() === copy.message.sentAt.getTime(),
				)?.uid;
			}
			if (replacement) occupied.add(replacement);
			await this.db.emailMessageSync.updateMany({
				where: {
					id: copy.id,
					providerDeletedAt: null,
					providerMessageId: copy.providerMessageId,
				},
				data: replacement
					? { providerMessageId: String(replacement), providerMissingAt: null }
					: { providerDeletedAt: now, providerMissingAt: null, inbox: false },
			});
		}
	}

	private client(input: {
		email: string;
		host: string;
		password: string;
		port?: number;
		secure?: boolean;
	}): ImapFlow {
		const client = new ImapFlow({
			host: input.host,
			port: input.port ?? 993,
			secure: input.secure ?? true,
			doSTARTTLS: !(input.secure ?? true),
			auth: { user: input.email, pass: input.password },
			disableAutoIdle: true,
			connectionTimeout: CONNECTION_TIMEOUT_MS,
			greetingTimeout: IMAP_GREETING_TIMEOUT_MS,
			socketTimeout: SOCKET_TIMEOUT_MS,
			maxLiteralSize: MAX_LITERAL_SIZE,
			logger: false,
		});
		client.on("error", (error: unknown) => {
			this.logger.warn({
				operation: "mail.imap",
				result: "connection_error",
				errorName:
					error instanceof Error ? error.constructor.name : typeof error,
				errorCode: errorCode(error),
			});
		});
		return client;
	}

	private async messageIds(
		client: ImapFlow,
		lastUid: number | null,
	): Promise<number[]> {
		const result = await client.search(
			lastUid === null ? { all: true } : { uid: `${lastUid + 1}:*` },
			{ uid: true },
		);
		if (result === false)
			throw Object.assign(new Error("IMAP UID SEARCH for new mail failed."), {
				code: "ImapSearchFailed",
			});
		return result
			.filter((id) => lastUid === null || id > lastUid)
			.sort((a, b) => a - b);
	}

	private async parse(
		source: Buffer,
		uid: number,
		flags: MessageFlags,
	): Promise<ParsedMessage | null> {
		const message = await simpleParser(source, {
			skipImageLinks: true,
			maxHtmlLengthToParse: 1_000_000,
		});
		const rawMessageId = message.messageId;
		const from = participantOf(message.from);
		const sentAt = message.date;
		const rfcMessageId = rawMessageId ? normaliseMessageId(rawMessageId) : "";
		if (!rfcMessageId || !from || !sentAt || Number.isNaN(sentAt.getTime()))
			return null;

		const references = Array.isArray(message.references)
			? message.references
			: message.references
				? [message.references]
				: [];
		const root = references[0] ?? message.inReplyTo ?? rawMessageId;

		const rootId = normaliseMessageId(root ?? rfcMessageId) || rfcMessageId;
		const body = stripQuotedHistory((message.text ?? "").replaceAll("\0", ""));

		return {
			rfcMessageId,
			originalRfcMessageId: rawMessageId?.trim() || null,
			rootMessageId: rootId,
			replyReferences: messageReplyReferences(references, message.inReplyTo),
			inReplyTo: message.inReplyTo
				? normaliseMessageId(message.inReplyTo)
				: null,
			subject: message.subject?.replaceAll("\0", "").trim() || null,
			from,
			recipients: [
				...recipientsOf(message.to, "to"),
				...recipientsOf(message.cc, "cc"),
			],
			replyTo: recipientsOf(message.replyTo, "to"),
			returnPath: mailReturnPath(
				message.headerLines
					.find((entry) => entry.key.toLowerCase() === "return-path")
					?.line.replace(/^return-path\s*:/i, ""),
			),
			autoResponse: isAutomaticMail(
				message.headers.get("auto-submitted"),
				message.headers.get("precedence"),
			),
			body: body.slice(0, MAX_BODY_LENGTH),
			bodyHtml:
				typeof message.html === "string"
					? message.html.replaceAll("\0", "").slice(0, MAX_HTML_LENGTH)
					: null,
			sentAt,
			zohoMessageId: String(uid),
			isRead: flags.seen,
			starred: flags.flagged,
			attachments: (message.attachments ?? [])
				.filter((attachment) => attachment.content)
				.map((attachment) => ({
					filename: attachment.filename?.trim() || "attachment",
					mimeType: attachment.contentType || null,
					size: attachment.content?.length ?? null,
					content: Buffer.from(attachment.content),
					contentId: attachment.contentId ?? null,
				})),
		};
	}

	private async handleFailure(
		row: ZohoMailbox,
		error: unknown,
		mailboxAccountId?: string,
		trace?: SyncTrace,
	): Promise<ZohoSyncOutcome> {
		const reason = error instanceof Error ? error.message : String(error);
		const reconnect = isAuthenticationFailure(error);
		const reasonCode = reconnect
			? "authentication_failed"
			: failureReasonCode(error, reason);
		const safe = safeReason(reason, reasonCode);
		const failed = {
			where: { id: row.id },
			data: {
				status: reconnect
					? GoogleSyncStatus.NEEDS_RECONNECT
					: GoogleSyncStatus.FAILED,
				lastError: safe,
				retryAfter: reconnect ? null : new Date(Date.now() + RETRY_DELAY_MS),
			},
		};
		if (mailboxAccountId) await this.db.mailboxAccount.update(failed);
		else await this.db.zohoMailbox.update(failed);
		const failedAt = Date.now();
		this.logger.warn({
			message: "Zoho IMAP sync failed",
			userId: row.userId,
			reconnect,
			...(trace
				? {
						folder: trace.folder,
						step: trace.step,
						stepMs: failedAt - trace.stepAt,
						totalMs: failedAt - trace.startedAt,
						completedFolders: trace.folders,
					}
				: {}),
			errorName: error instanceof Error ? error.constructor.name : typeof error,
			errorCode: errorCode(error),
			reasonCode,
		});
		return {
			userId: row.userId,
			status: reconnect ? "reconnect" : "failed",
			reason: safe,
		};
	}
}

type Address = { value: Array<{ address?: string; name?: string }> };

function participantOf(value: Address | undefined): Participant | null {
	const item = value?.value[0];
	const email = item?.address?.trim().toLowerCase();
	if (!email || !isEmail(email)) return null;
	return { email, name: item?.name?.trim() || null };
}

function recipientsOf(
	value: Address | Address[] | undefined,
	kind: "to" | "cc",
): { email: string; name: string | null; kind: "to" | "cc" }[] {
	const groups = Array.isArray(value) ? value : value ? [value] : [];
	const seen = new Set<string>();
	return groups.flatMap((group) =>
		group.value.flatMap((item) => {
			const email = item.address?.trim().toLowerCase();
			if (!email || seen.has(email) || !isEmail(email)) return [];
			seen.add(email);
			return [{ email, name: item.name?.trim() || null, kind }];
		}),
	);
}

function isEmail(value: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function resolveFolderSnapshot(
	client: Pick<ImapFlow, "search">,
	mailbox: {
		uidValidity: bigint;
		uidNext?: number;
		exists?: number;
	},
): Promise<FolderSnapshot> {
	const uidValidity = mailbox.uidValidity.toString();
	if (
		typeof mailbox.uidNext === "number" &&
		Number.isInteger(mailbox.uidNext) &&
		mailbox.uidNext > 0
	) {
		return {
			uidValidity,
			lastUid: Math.max(0, mailbox.uidNext - 1),
		};
	}
	if (mailbox.exists === 0) {
		return { uidValidity, lastUid: 0 };
	}
	const listed = await client.search({ all: true }, { uid: true });
	const lastUid =
		Array.isArray(listed) && listed.length > 0 ? Math.max(...listed) : 0;
	return { uidValidity, lastUid };
}

function isVirtualOrDraftFolder(path: string, specialUse: string): boolean {
	return (
		["\\drafts", "\\all", "\\flagged", "\\important"].includes(specialUse) ||
		/^(drafts?|草稿(?:箱|夾|夹)?)$/i.test(path)
	);
}

async function close(client: ImapFlow): Promise<void> {
	try {
		if (client.usable) await client.logout();
		else client.close();
	} catch {
		client.close();
	}
}

function errorCode(error: unknown): string | null {
	if (typeof error !== "object" || error === null || !("code" in error))
		return null;
	const code = (error as { code: unknown }).code;
	return typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code)
		? code
		: null;
}

function isAuthenticationFailure(error: unknown): boolean {
	return (
		(error instanceof Error &&
			error.constructor.name === "AuthenticationFailure") ||
		(typeof error === "object" &&
			error !== null &&
			(("authenticationFailed" in error &&
				error.authenticationFailed === true) ||
				("serverResponseCode" in error &&
					error.serverResponseCode === "AUTHENTICATIONFAILED"))) ||
		/auth(?:entication)? failed|invalid credentials|login failed|invalid password|wrong password/i.test(
			error instanceof Error ? error.message : String(error),
		)
	);
}

const FAILURE_REASON_CODE = /^[a-z][a-z0-9_]{0,39}$/;

function failureReasonCode(error: unknown, reason: string): string {
	const explicit =
		typeof error === "object" && error !== null && "reasonCode" in error
			? (error as { reasonCode?: unknown }).reasonCode
			: null;
	if (typeof explicit === "string" && FAILURE_REASON_CODE.test(explicit))
		return explicit;
	if (/uidvalidity|continuity/i.test(reason)) return "uidvalidity_changed";
	if (/unparsed/i.test(reason)) return "unparsed_message";
	if (/missing source/i.test(reason)) return "missing_source";
	if (/incomplete(?: or inconsistent)? message batch/i.test(reason))
		return "incomplete_batch";
	if (/incomplete(?: message)? source/i.test(reason))
		return "incomplete_source";
	if (/uid search|imap search|search failed/i.test(reason))
		return "imap_search_failed";
	const networkReason = imapTransientConnectionReason(errorCode(error));
	if (networkReason) return networkReason;
	if (/timed? out|timeout/i.test(reason)) return "network_timeout";
	if (/socket|network|connect|econn|enotfound|eai_again|epipe/i.test(reason))
		return "network_error";
	return "unknown";
}

function safeReason(value: string, reasonCode: string): string {
	if (/incomplete|missing source|unparsed|UIDVALIDITY|continuity/i.test(value))
		return "A message is incomplete or mailbox identity changed. Sync is paused without advancing the cursor; inspect the original mailbox before retrying.";
	if (reasonCode === "authentication_failed") {
		return "Zoho Mail rejected the app password. Reconnect with a new app password.";
	}
	if (reasonCode === "network_timeout")
		return "连接 IMAP 服务器超时。请稍后重试。";
	if (reasonCode === "network_error")
		return "IMAP 连接出现网络错误。请检查服务器地址、端口及网络后重试。";
	if (/timed? out|connect|socket|network|enotfound|econn/i.test(value)) {
		return "Zoho Mail could not be reached. Verify the selected region and try again.";
	}
	return "Zoho Mail did not complete the sync. Try again later.";
}
