import type { Db } from "@crm/db";
import { Prisma } from "@crm/db";
import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { CustomerScheduleReminderGenerationService } from "./customer-schedule-reminder-generation.service";

@Injectable()
export class CustomerScheduleReminderRunnerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(
		CustomerScheduleReminderRunnerService.name,
	);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	private stopping = false;
	private cursor?: string;
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerScheduleReminderGenerationService)
		private readonly generation: CustomerScheduleReminderGenerationService,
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
		} catch (error) {
			this.logger.error(
				{ message: "Customer schedule reminder scan failed" },
				error instanceof Error ? error.stack : String(error),
			);
		} finally {
			this.pending = undefined;
		}
	}
	private async run() {
		const now = new Date();
		const rows = await this.db.customerSchedule.findMany({
			where: {
				canceledAt: null,
				reminders: { not: Prisma.DbNull },
				OR: [
					{ companyId: null },
					{ company: { is: { poolState: "PRIVATE" } } },
				],
				...(this.cursor ? { id: { gt: this.cursor } } : {}),
			},
			orderBy: { id: "asc" },
			take: 20,
			select: { id: true },
		});
		for (const row of rows) {
			if (this.stopping) return;
			try {
				await this.generation.generate(row.id, now);
			} catch (error) {
				this.logger.error(
					{ message: "Customer schedule reminder generation failed" },
					error instanceof Error ? error.stack : String(error),
				);
			}
			this.cursor = row.id;
		}
		if (rows.length < 20) this.cursor = undefined;
	}
	async onApplicationShutdown() {
		this.stopping = true;
		if (this.timer) clearInterval(this.timer);
		await this.pending;
	}
}
