import type { Db } from "@crm/db";
import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { CustomerExportRunnerService } from "./customer-export-runner.service";
import {
	customerExportQueueEnabled,
	customerExportStorageRoot,
} from "./customer-export-storage";

@Injectable()
export class CustomerExportQueueService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(CustomerExportQueueService.name);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	private stopping = false;
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerExportRunnerService)
		private readonly runner: CustomerExportRunnerService,
	) {}

	onApplicationBootstrap() {
		const explicitlyEnabled =
			process.env.CUSTOMER_EXPORT_QUEUE_ENABLED?.trim().toLowerCase() ===
			"true";
		if (
			(process.env.NODE_ENV === "test" && !explicitlyEnabled) ||
			!customerExportQueueEnabled() ||
			!customerExportStorageRoot() ||
			this.timer ||
			this.stopping
		)
			return;
		this.timer = setInterval(() => void this.tick(), 30000);
		this.timer.unref();
		void this.tick();
	}

	async tick(root = customerExportStorageRoot()) {
		if (!root || !customerExportQueueEnabled() || this.stopping || this.pending)
			return;
		this.pending = this.run(root);
		try {
			await this.pending;
		} finally {
			this.pending = undefined;
		}
	}

	private async run(root: string) {
		try {
			const now = new Date();
			const jobs = await this.db.customerExportJob.findMany({
				where: {
					OR: [
						{ status: "QUEUED" },
						{ status: "RUNNING", leaseExpiresAt: { lte: now } },
					],
				},
				orderBy: [{ createdAt: "asc" }, { id: "asc" }],
				take: 5,
				select: { id: true },
			});
			for (const job of jobs) {
				if (this.stopping || !customerExportQueueEnabled()) break;
				try {
					await this.runner.run(job.id, root);
				} catch {
					this.logger.error({
						message:
							"Customer export job execution failed; persisted state retained",
						jobId: job.id,
					});
				}
			}
		} catch {
			this.logger.error({ message: "Customer export queue scan failed" });
		}
	}

	async onApplicationShutdown() {
		this.stopping = true;
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
		await this.pending;
	}
}
