import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { mailSendQueueEnabled } from "./mail-queue-runtime";
import { MailSendJobsService } from "./mail-send-jobs.service";

@Injectable()
export class MailSendSchedulerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(MailSendSchedulerService.name);
	private timer: ReturnType<typeof setInterval> | null = null;
	private running: Promise<void> | null = null;

	constructor(
		@Inject(MailSendJobsService) private readonly jobs: MailSendJobsService,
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
		this.running = this.run().finally(() => {
			this.running = null;
		});
	}

	private async run() {
		try {
			await this.jobs.runDue();
		} catch {
			this.logger.warn({
				operation: "mail.scheduled_send",
				result: "deferred",
			});
		}
	}
}
