import type { Db } from "@crm/db";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import {
	deliverCustomerPoolNotification,
	recoverCustomerPoolNotificationDelivery,
} from "./customer-pool-notification-delivery";
import {
	enqueueCustomerPoolNotifications,
	reconcileCustomerPoolNotification,
} from "./customer-pool-notification-queue";

@Injectable()
export class CustomerPoolNotificationRunnerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(
		CustomerPoolNotificationRunnerService.name,
	);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	private stopping = false;
	private taskCursor?: string;
	private ruleCursor?: string;
	private companyCursor?: string;

	constructor(@InjectDatabase() private readonly db: Db) {}

	onApplicationBootstrap() {
		this.timer = setInterval(() => void this.tick(), 30_000);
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
				message: "Customer pool notification scan needs retry",
			});
		} finally {
			this.pending = undefined;
		}
	}

	private async run() {
		const now = new Date();
		await recoverCustomerPoolNotificationDelivery(this.db, now);
		const tasks = await this.db.customerPoolNotification.findMany({
			where: {
				status: { in: ["PENDING", "SENT", "FAILED"] },
				...(this.taskCursor ? { id: { gt: this.taskCursor } } : {}),
			},
			orderBy: { id: "asc" },
			take: 25,
			select: { id: true },
		});
		for (const task of tasks) {
			if (this.stopping) return;
			try {
				await reconcileCustomerPoolNotification(this.db, task.id, now);
				if (this.stopping) return;
				await deliverCustomerPoolNotification(this.db, task.id, process.env);
			} catch {
				this.logger.warn({
					message: "Customer pool notification task needs retry",
					operation: "customer.pool.notification.process",
					result: "deferred",
				});
			}
			this.taskCursor = task.id;
		}
		if (tasks.length < 25) this.taskCursor = undefined;
		for (let index = 0; index < 10 && !this.stopping; index++) {
			const rule = await this.db.customerPoolRule.findFirst({
				where: {
					enabled: true,
					startsAt: { lte: now },
					...(this.ruleCursor
						? { id: { [this.companyCursor ? "gte" : "gt"]: this.ruleCursor } }
						: {}),
				},
				orderBy: { id: "asc" },
				select: { id: true },
			});
			if (!rule) {
				this.ruleCursor = undefined;
				this.companyCursor = undefined;
				return;
			}
			if (this.companyCursor && rule.id !== this.ruleCursor)
				this.companyCursor = undefined;
			try {
				const page = await enqueueCustomerPoolNotifications(
					this.db,
					rule.id,
					now,
					100,
					this.companyCursor,
				);
				this.ruleCursor = rule.id;
				this.companyCursor = page.nextCursor ?? undefined;
				if (this.companyCursor) return;
			} catch (error) {
				if (
					!(
						error instanceof ConflictException ||
						error instanceof ForbiddenException ||
						error instanceof NotFoundException
					)
				)
					this.logger.warn({
						message: "Customer pool notification rule needs retry",
						operation: "customer.pool.notification.enqueue",
						result: "deferred",
					});
				this.ruleCursor = rule.id;
				this.companyCursor = undefined;
			}
		}
	}

	async onApplicationShutdown() {
		this.stopping = true;
		if (this.timer) clearInterval(this.timer);
		await this.pending;
	}
}
