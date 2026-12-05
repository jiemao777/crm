import type { Db } from "@crm/db";
import {
	ConflictException,
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { ZodError } from "zod";
import { InjectDatabase } from "../database/database.constants";
import { CustomerFollowTaskBatchService } from "./customer-follow-task-batch.service";
import { CustomerFollowTaskReconcileService } from "./customer-follow-task-reconcile.service";
import { CustomerFollowTaskConcurrencyException } from "./customer-follow-task-transaction";

@Injectable()
export class CustomerFollowTaskRunnerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(CustomerFollowTaskRunnerService.name);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	private stopping = false;
	private taskCursor?: string;
	private ruleCursor?: string;
	private ruleId?: string;
	private executorCursor?: string;
	private executorId?: string;
	private companyCursor?: string;
	private nextGenerationAt = 0;
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerFollowTaskBatchService)
		private readonly batch: CustomerFollowTaskBatchService,
		@Inject(CustomerFollowTaskReconcileService)
		private readonly reconcile: CustomerFollowTaskReconcileService,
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
		} finally {
			this.pending = undefined;
		}
	}
	private advanceRule() {
		this.ruleCursor = this.ruleId;
		this.ruleId = undefined;
		this.executorCursor = undefined;
		this.executorId = undefined;
		this.companyCursor = undefined;
	}
	private async run() {
		const now = new Date();
		try {
			const tasks = await this.db.customerFollowTask.findMany({
				where: {
					status: "PENDING",
					...(this.taskCursor ? { id: { gt: this.taskCursor } } : {}),
				},
				orderBy: { id: "asc" },
				take: 50,
				select: { id: true },
			});
			for (const task of tasks) {
				if (this.stopping) return;
				try {
					await this.reconcile.reconcile(task.id, now);
				} catch (error) {
					this.logger.error(
						{ message: "Customer follow task reconciliation failed" },
						error instanceof Error ? error.stack : String(error),
					);
				}
				this.taskCursor = task.id;
			}
			if (tasks.length < 50) this.taskCursor = undefined;
		} catch (error) {
			this.logger.error(
				{ message: "Customer follow task scan failed" },
				error instanceof Error ? error.stack : String(error),
			);
		}
		if (this.stopping || now.getTime() < this.nextGenerationAt) return;
		try {
			if (!this.ruleId) {
				const next = await this.db.customerFollowTaskRule.findFirst({
					where: {
						enabled: true,
						deletedAt: null,
						...(this.ruleCursor ? { id: { gt: this.ruleCursor } } : {}),
					},
					orderBy: { id: "asc" },
					select: { id: true },
				});
				if (!next) {
					this.ruleCursor = undefined;
					this.nextGenerationAt = now.getTime() + 86400000;
					return;
				}
				this.ruleId = next.id;
			}
			const rule = await this.db.customerFollowTaskRule.findUnique({
				where: { id: this.ruleId },
				select: {
					enabled: true,
					deletedAt: true,
					roleIds: true,
					executorMode: true,
					memberIds: true,
				},
			});
			if (!rule?.enabled || rule.deletedAt) {
				this.advanceRule();
				return;
			}
			if (!this.executorId) {
				const executor = await this.db.accessMember.findFirst({
					where: {
						...(rule.executorMode === "MEMBER"
							? {
									userId: {
										in: rule.memberIds,
										...(this.executorCursor ? { gt: this.executorCursor } : {}),
									},
								}
							: { roleIds: { hasSome: rule.roleIds } }),
						...(this.executorCursor && rule.executorMode !== "MEMBER"
							? { userId: { gt: this.executorCursor } }
							: {}),
					},
					orderBy: { userId: "asc" },
					select: { userId: true },
				});
				if (!executor) {
					this.advanceRule();
					return;
				}
				this.executorId = executor.userId;
			}
			const result = await this.batch.generatePage(
				this.ruleId,
				this.executorId,
				now,
				50,
				this.companyCursor,
			);
			this.companyCursor = result.nextCursor ?? undefined;
			if (!result.nextCursor) {
				this.executorCursor = this.executorId;
				this.executorId = undefined;
			}
		} catch (error) {
			if (
				error instanceof ZodError ||
				(error instanceof ConflictException &&
					!(error instanceof CustomerFollowTaskConcurrencyException))
			) {
				this.logger.warn({
					message: "Customer follow task rule requires configuration",
				});
				this.advanceRule();
			} else
				this.logger.error(
					{ message: "Customer follow task generation failed" },
					error instanceof Error ? error.stack : String(error),
				);
		}
	}
	async onApplicationShutdown() {
		this.stopping = true;
		if (this.timer) clearInterval(this.timer);
		await this.pending;
	}
}
