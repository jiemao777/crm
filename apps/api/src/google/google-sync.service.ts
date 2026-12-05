import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { safeSyncReason } from "../mail/sync-safety";
import { MailAccountsService } from "../mail-accounts/mail-accounts.service";
import { CalendarSyncService } from "./calendar-sync.service";
import { GmailSyncService } from "./gmail-sync.service";
import type { SyncSource } from "./google.constants";
import { GoogleConnectionService } from "./google-connection.service";
import { SyncStateService } from "./sync-state.service";
import { ZohoConnectionService } from "./zoho-connection.service";

const TICK_BUDGET_MS = 60_000;

export type TickSummary = {
	attempted: number;
	synced: number;
	skipped: number;
	failed: number;
	durationMs: number;
};

@Injectable()
export class GoogleSyncService {
	private readonly logger = new Logger(GoogleSyncService.name);

	constructor(
		private readonly state: SyncStateService,
		private readonly calendar: CalendarSyncService,
		private readonly gmail: GmailSyncService,
		private readonly connections: GoogleConnectionService,
		private readonly zoho: ZohoConnectionService,
		private readonly accounts?: MailAccountsService,
	) {}

	async runDue(): Promise<TickSummary> {
		const startedAt = Date.now();
		const summary: TickSummary = {
			attempted: 0,
			synced: 0,
			skipped: 0,
			failed: 0,
			durationMs: 0,
		};

		await this.connections.reconcileAll();

		const due = await this.state.due(new Date());

		for (const row of due) {
			if (Date.now() - startedAt > TICK_BUDGET_MS) {
				this.logger.log({
					message: "Sync tick budget reached",
					remaining: due.length - summary.attempted,
				});
				break;
			}

			summary.attempted += 1;

			try {
				const outcome =
					row.source === "calendar"
						? await this.calendar.sync(row)
						: await this.gmail.sync(row);

				if (outcome === null || outcome.status === "skipped") {
					summary.skipped += 1;
				} else if (
					outcome.status === "failed" ||
					outcome.status === "reconnect"
				) {
					summary.failed += 1;
				} else {
					summary.synced += 1;
				}
			} catch (error) {
				summary.failed += 1;
				await this.state.markFailed(
					row.id,
					error instanceof Error ? error.message : String(error),
				);
				this.logger.error(
					{
						message: "Sync threw",
						userId: row.userId,
						source: row.source,
					},
					safeSyncReason(error),
				);
			}
		}

		if (Date.now() - startedAt <= TICK_BUDGET_MS) {
			try {
				const zoho = await this.zoho.runDue(
					new Date(),
					startedAt + TICK_BUDGET_MS,
				);
				const additional = this.accounts
					? await this.accounts.runDue(new Date(), startedAt + TICK_BUDGET_MS)
					: { attempted: 0, synced: 0, failed: 0, skipped: 0 };
				for (const key of ["attempted", "synced", "failed", "skipped"] as const)
					summary[key] += additional[key];
				summary.attempted += zoho.attempted;
				summary.synced += zoho.synced;
				summary.skipped += zoho.skipped;
				summary.failed += zoho.failed;
			} catch (error) {
				summary.failed += 1;
				this.logger.error(
					{ message: "Zoho IMAP sync tick threw" },
					safeSyncReason(error),
				);
			}
		}

		summary.durationMs = Date.now() - startedAt;

		this.logger.log({
			message: "Google sync tick",
			attempted: summary.attempted,
			synced: summary.synced,
			skipped: summary.skipped,
			failed: summary.failed,
			durationMs: summary.durationMs,
		});

		return summary;
	}

	async runOne(userId: string, source: SyncSource, accountId?: string) {
		const row = await this.state.get(userId, source, accountId);
		if (!row) return null;

		return source === "calendar"
			? this.calendar.sync(row)
			: this.gmail.sync(row);
	}

	async runMailDue(): Promise<void> {
		const deadline = Date.now() + TICK_BUDGET_MS;
		await this.connections.reconcileAll();
		const due = await this.state.due(new Date());
		for (const row of due.filter(
			(row) => row.source === "gmail" || row.source.startsWith("gmail:"),
		)) {
			if (Date.now() >= deadline) break;
			try {
				await this.gmail.sync(row);
			} catch (error) {
				await this.state.markFailed(row.id, safeSyncReason(error));
			}
		}
		await this.zoho.runDue(new Date(), deadline);
		if (this.accounts) await this.accounts.runDue(new Date(), deadline);
	}

	async runForUser(userId: string): Promise<void> {
		await this.connections.onConnected(userId);
		for (const row of await this.state.listForUser(userId))
			await (row.source === "calendar"
				? this.calendar.sync(row)
				: this.gmail.sync(row));
	}

	async refreshMail(
		userId: string,
		accountId?: string,
	): Promise<{ providers: string[]; complete: boolean }> {
		if (this.accounts) {
			await this.connections.onConnected(userId);
			const accounts = await this.accounts.list(userId);
			const selected = accounts.items.filter(
				(item) =>
					item.owned && item.enabled && (!accountId || item.id === accountId),
			);
			if (accountId && !selected.length)
				throw new NotFoundException("Mailbox account not found or disabled.");
			if (selected.length) {
				for (const account of selected)
					await this.accounts.syncNow(userId, account.id);
				const current = await this.accounts.list(userId);
				return {
					providers: [
						...new Set(selected.map((item) => item.provider.toLowerCase())),
					],
					complete: current.items
						.filter((item) =>
							selected.some(
								(selectedAccount) => selectedAccount.id === item.id,
							),
						)
						.every((item) => item.status === "IDLE" && !item.retryAfter),
				};
			}
		}
		const [google, zoho] = await Promise.all([
			this.connections.status(userId),
			this.zoho.status(userId),
		]);
		const providers: string[] = [];
		if (
			google.sources.some(
				(source) => source.source === "gmail" && source.connected,
			)
		) {
			await this.runOne(userId, "gmail");
			providers.push("gmail");
		}
		if (zoho.connected) {
			await this.zoho.syncNow(userId);
			providers.push("zoho");
		}
		if (providers.length === 0) {
			throw new NotFoundException(
				"Connect Gmail or Zoho Mail before refreshing.",
			);
		}
		const [currentGoogle, currentZoho] = await Promise.all([
			this.connections.status(userId),
			this.zoho.status(userId),
		]);
		const gmail = currentGoogle.sources.find(
			(source) => source.source === "gmail",
		);
		const complete =
			(!providers.includes("gmail") ||
				(gmail?.connected && gmail.status === "IDLE" && !gmail.retryAfter)) &&
			(!providers.includes("zoho") ||
				(currentZoho.connected &&
					currentZoho.status === "IDLE" &&
					!currentZoho.retryAfter));
		return { providers, complete: Boolean(complete) };
	}
}
