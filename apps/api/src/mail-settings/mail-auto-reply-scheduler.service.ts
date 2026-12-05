import type { Db } from "@crm/db";
import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { mailSendQueueEnabled } from "../mail-automation/mail-queue-runtime";
import { MailAutoReplyEventsService } from "./mail-auto-reply-events.service";
import { MailAutoReplyLeaseService } from "./mail-auto-reply-lease.service";
import { MailAutoReplyRunnerService } from "./mail-auto-reply-runner.service";

@Injectable()
export class MailAutoReplySchedulerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(MailAutoReplySchedulerService.name);
	private timer: ReturnType<typeof setInterval> | null = null;
	private running: Promise<void> | null = null;
	private cursor: { id: string; createdAt: Date } | null = null;
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly leases: MailAutoReplyLeaseService,
		private readonly runner: MailAutoReplyRunnerService,
		private readonly events: MailAutoReplyEventsService,
	) {}
	onApplicationBootstrap() {
		if (!mailSendQueueEnabled()) return;
		this.timer = setInterval(() => this.tick(), 5_000);
		this.timer.unref();
		this.tick();
	}
	async onApplicationShutdown() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
		await this.running;
	}
	private tick() {
		if (this.running) return;
		this.running = this.runDue()
			.catch(() => {
				this.logger.warn({ operation: "mail.auto_reply", result: "deferred" });
			})
			.finally(() => {
				this.running = null;
			});
	}
	async runDue() {
		if (!mailSendQueueEnabled()) return;
		await this.leases.recoverExpired();
		await this.events.runDue();
		const rows = await this.db.mailAutoReplyDelivery.findMany({
			where: {
				status: "PENDING",
				...(this.cursor
					? {
							OR: [
								{ createdAt: { gt: this.cursor.createdAt } },
								{
									createdAt: this.cursor.createdAt,
									id: { gt: this.cursor.id },
								},
							],
						}
					: {}),
			},
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			take: 20,
			select: { id: true, createdAt: true },
		});
		for (const row of rows) {
			try {
				await this.runner.run(row.id);
			} catch {
				this.logger.warn({
					operation: "mail.auto_reply.run",
					result: "deferred",
				});
			}
		}
		this.cursor = rows.length === 20 ? (rows.at(-1) ?? null) : null;
	}
}
