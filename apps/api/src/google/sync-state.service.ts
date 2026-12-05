import {
	type Db,
	GoogleSyncStatus,
	type MailboxSyncModel as MailboxSync,
} from "@crm/db";
import { Injectable, Logger } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { safeSyncReason } from "../mail/sync-safety";
import type { SyncSource } from "./google.constants";

@Injectable()
export class SyncStateService {
	private readonly logger = new Logger(SyncStateService.name);

	constructor(@InjectDatabase() private readonly db: Db) {}

	async get(
		userId: string,
		source: SyncSource | `gmail:${string}`,
		accountId?: string,
	): Promise<MailboxSync | null> {
		if (accountId)
			return this.db.mailboxSync.findFirst({
				where: {
					userId,
					mailboxAccountId: accountId,
					OR: [{ source: "gmail" }, { source: { startsWith: "gmail:" } }],
				},
			});
		return this.db.mailboxSync.findUnique({
			where: { userId_source: { userId, source } },
		});
	}

	async listForUser(userId: string): Promise<MailboxSync[]> {
		return this.db.mailboxSync.findMany({ where: { userId } });
	}

	async due(now: Date): Promise<MailboxSync[]> {
		return this.db.mailboxSync.findMany({
			where: {
				user: { disabledAt: null },
				AND: [
					{
						OR: [
							{ mailboxAccountId: null },
							{ mailboxAccount: { enabled: true } },
						],
					},
				],
				status: { notIn: [GoogleSyncStatus.NEEDS_RECONNECT] },
				OR: [{ retryAfter: null }, { retryAfter: { lte: now } }],
			},
			orderBy: [{ lastSyncedAt: { sort: "asc", nulls: "first" } }],
		});
	}

	async ensure(
		userId: string,
		source: SyncSource | `gmail:${string}`,
		options: { autoCreate: boolean; mailboxAccountId?: string },
	): Promise<MailboxSync> {
		const existing = await this.get(userId, source);
		if (!existing)
			return this.db.mailboxSync.create({
				data: {
					userId,
					source,
					status: GoogleSyncStatus.IDLE,
					autoCreate: options.autoCreate,
					mailboxAccountId: options.mailboxAccountId,
				},
			});
		return this.db.mailboxSync.update({
			where: { id: existing.id },
			data: {
				status: GoogleSyncStatus.IDLE,
				lastError: null,
				retryAfter: null,
			},
		});
	}

	async markRunning(
		id: string,
		expectedCursor?: string | null,
	): Promise<boolean> {
		const result = await this.db.mailboxSync.updateMany({
			where: {
				id,
				...(expectedCursor !== undefined ? { cursor: expectedCursor } : {}),
			},
			data: { status: GoogleSyncStatus.RUNNING, lastError: null },
		});
		return result.count > 0;
	}

	async settle(
		id: string,
		update: {
			cursor?: string | null;
			status: GoogleSyncStatus;
		},
		expectedCursor?: string | null,
	): Promise<void> {
		await this.db.mailboxSync.updateMany({
			where: {
				id,
				...(expectedCursor !== undefined ? { cursor: expectedCursor } : {}),
			},
			data: {
				...update,
				lastSyncedAt: new Date(),
				lastError: null,
				retryAfter: null,
			},
		});
		await this.mirrorAccount(id);
	}

	async clearCursor(id: string, reason: string): Promise<void> {
		this.logger.warn({
			message: "Sync cursor invalidated — resuming from now",
			syncId: id,
			reason: safeSyncReason(reason),
		});

		await this.db.mailboxSync.update({
			where: { id },
			data: {
				cursor: null,
				status: GoogleSyncStatus.IDLE,
				lastError: null,
			},
		});
	}

	async markNeedsReconnect(
		id: string,
		reason: string,
		expectedCursor?: string | null,
	): Promise<void> {
		await this.db.mailboxSync.updateMany({
			where: {
				id,
				...(expectedCursor !== undefined ? { cursor: expectedCursor } : {}),
			},
			data: {
				status: GoogleSyncStatus.NEEDS_RECONNECT,
				lastError: safeSyncReason(reason),
				retryAfter: null,
			},
		});
		await this.mirrorAccount(id);
	}

	async markRateLimited(
		id: string,
		retryAfterMs: number,
		expectedCursor?: string | null,
	): Promise<void> {
		await this.db.mailboxSync.updateMany({
			where: {
				id,
				...(expectedCursor !== undefined ? { cursor: expectedCursor } : {}),
			},
			data: {
				status: GoogleSyncStatus.IDLE,
				retryAfter: new Date(Date.now() + retryAfterMs),
			},
		});
		await this.mirrorAccount(id);
	}

	async markFailed(
		id: string,
		reason: string,
		expectedCursor?: string | null,
	): Promise<void> {
		await this.db.mailboxSync.updateMany({
			where: {
				id,
				...(expectedCursor !== undefined ? { cursor: expectedCursor } : {}),
			},
			data: {
				status: GoogleSyncStatus.FAILED,
				lastError: safeSyncReason(reason),
			},
		});
		await this.mirrorAccount(id);
	}

	async setAutoCreate(
		userId: string,
		source: SyncSource,
		enabled: boolean,
	): Promise<void> {
		await this.db.mailboxSync.updateMany({
			where: { userId, source },
			data: { autoCreate: enabled },
		});
	}

	async remove(userId: string, source?: SyncSource): Promise<void> {
		await this.db.mailboxSync.deleteMany({
			where: { userId, ...(source ? { source } : {}) },
		});
	}

	private async mirrorAccount(syncId: string) {
		const row = await this.db.mailboxSync.findUnique({ where: { id: syncId } });
		if (!row?.mailboxAccountId) return;
		await this.db.mailboxAccount.updateMany({
			where: { id: row.mailboxAccountId, userId: row.userId },
			data: {
				status: row.status,
				lastSyncedAt: row.lastSyncedAt,
				lastError: row.lastError,
				retryAfter: row.retryAfter,
			},
		});
	}
}
