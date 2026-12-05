import type { Db } from "@crm/db";
import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
	Optional,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { CustomerMailReplyTaskCompletionService } from "./customer-mail-reply-task-completion.service";
import { CustomerMailReplyTaskEventsService } from "./customer-mail-reply-task-events.service";
import { CustomerMailReplyTaskReconcileService } from "./customer-mail-reply-task-reconcile.service";

@Injectable()
export class CustomerMailReplyTaskRunnerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(CustomerMailReplyTaskRunnerService.name);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	private stopping = false;
	private cursor?: { id: string; createdAt: Date };
	private recoveryCursor?: string;
	private reconcileCursor?: string;
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerMailReplyTaskEventsService)
		private readonly events: CustomerMailReplyTaskEventsService,
		@Optional()
		@Inject(CustomerMailReplyTaskCompletionService)
		private readonly completion?: CustomerMailReplyTaskCompletionService,
		@Optional()
		@Inject(CustomerMailReplyTaskReconcileService)
		private readonly reconciliation?: CustomerMailReplyTaskReconcileService,
	) {}

	onApplicationBootstrap() {
		this.timer = setInterval(() => void this.tick(), 30000);
		this.timer.unref();
		void this.tick();
	}

	async tick() {
		if (this.stopping || this.pending) return;
		this.pending = this.run();
		try {
			await this.pending;
		} catch {
			this.logger.warn({
				operation: "customer.mail_reply.scan",
				result: "deferred",
			});
		} finally {
			this.pending = undefined;
		}
	}

	private async run() {
		const now = new Date();
		const rows = await this.db.customerMailReplyEvent.findMany({
			where: {
				processedAt: null,
				AND: [
					{ OR: [{ retryAt: null }, { retryAt: { lte: now } }] },
					{ OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] },
					...(this.cursor
						? [
								{
									OR: [
										{ createdAt: { gt: this.cursor.createdAt } },
										{
											createdAt: this.cursor.createdAt,
											id: { gt: this.cursor.id },
										},
									],
								},
							]
						: []),
				],
			},
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			take: 25,
			select: { id: true, createdAt: true },
		});
		for (const row of rows) {
			if (this.stopping) return;
			try {
				await this.events.process(row.id, now);
			} catch {
				this.logger.warn({
					operation: "customer.mail_reply.event_scan",
					result: "deferred",
				});
			}
			this.cursor = row;
		}
		if (rows.length < 25) this.cursor = undefined;
		if (!this.stopping && this.reconciliation) {
			const result = await this.reconciliation.reconcilePage(
				this.reconcileCursor,
			);
			this.reconcileCursor = result.nextCursor;
		}
		if (!this.stopping && this.completion) {
			const result = await this.completion.reconcilePage(this.recoveryCursor);
			this.recoveryCursor = result.nextCursor;
		}
	}

	async onApplicationShutdown() {
		this.stopping = true;
		if (this.timer) clearInterval(this.timer);
		await this.pending;
	}
}
