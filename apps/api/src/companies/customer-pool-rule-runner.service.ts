import type { Db } from "@crm/db";
import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import {
	dispatchCustomerPoolRuleRuns,
	enqueueCustomerPoolRuleRuns,
} from "./customer-pool-rule-dispatch";
import { CustomerPoolTransitionsService } from "./customer-pool-transitions.service";

@Injectable()
export class CustomerPoolRuleRunnerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(CustomerPoolRuleRunnerService.name);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	private stopping = false;
	private cursor?: string;
	private checkedAt?: Date;

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly transitions: CustomerPoolTransitionsService,
	) {}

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
		} finally {
			this.pending = undefined;
		}
	}

	private async run() {
		this.checkedAt ??= new Date(Math.floor(Date.now() / 60_000) * 60_000);
		try {
			const result = await enqueueCustomerPoolRuleRuns(
				this.db,
				this.checkedAt,
				100,
				this.cursor,
			);
			this.cursor = result.nextCursor ?? undefined;
			if (result.failed)
				this.logger.warn({
					message: "Customer pool rule enqueue needs retry",
					ruleId: result.failed,
				});
			else if (!this.cursor) this.checkedAt = undefined;
		} catch (error) {
			this.logger.error(
				{ message: "Customer pool rule enqueue failed" },
				error instanceof Error ? error.stack : String(error),
			);
		}
		if (this.stopping) return;
		try {
			const results = await dispatchCustomerPoolRuleRuns(
				this.db,
				this.transitions,
				new Date(),
				10,
			);
			const failedCount = results.filter(
				(result) => result.status === "DISPATCH_FAILED",
			).length;
			if (failedCount)
				this.logger.warn({
					message: "Customer pool rule dispatch needs retry",
					failedCount,
				});
		} catch (error) {
			this.logger.error(
				{ message: "Customer pool rule dispatch failed" },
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
