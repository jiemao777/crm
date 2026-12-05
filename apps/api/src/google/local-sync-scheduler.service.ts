import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { EnvironmentVariables } from "../config/env.validation";
import { GoogleSyncService } from "./google-sync.service";
import { ProviderDraftSyncService } from "./provider-draft-sync.service";

export const LOCAL_SYNC_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class LocalSyncSchedulerService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(LocalSyncSchedulerService.name);
	private timer: ReturnType<typeof setInterval> | null = null;
	private running: Promise<void> | null = null;

	constructor(
		private readonly sync: GoogleSyncService,
		private readonly config: ConfigService<EnvironmentVariables, true>,
		private readonly providerDrafts?: ProviderDraftSyncService,
	) {}

	onApplicationBootstrap(): void {
		const explicit = this.config.get("MAIL_AUTO_SYNC_ENABLED", { infer: true });
		if (
			explicit === "false" ||
			(explicit !== "true" &&
				this.config.get("NODE_ENV", { infer: true }) !== "development")
		) {
			return;
		}

		const intervalMs =
			(this.config.get("MAIL_SYNC_INTERVAL_SECONDS", { infer: true }) ||
				LOCAL_SYNC_INTERVAL_MS / 1000) * 1000;
		this.timer = setInterval(() => {
			this.scheduleRun();
		}, intervalMs);
		this.timer.unref();

		this.logger.log({
			message: "Local mailbox sync scheduled",
			intervalMs,
		});
		this.scheduleRun();
	}

	async onApplicationShutdown(): Promise<void> {
		if (this.timer) {
			clearInterval(this.timer);
			this.timer = null;
		}
		await this.running;
	}

	private scheduleRun(): void {
		if (this.running) return;
		this.running = this.run().finally(() => {
			this.running = null;
		});
	}

	private async run(): Promise<void> {
		try {
			if (
				this.config.get("MAIL_AUTO_SYNC_ENABLED", { infer: true }) === "true"
			) {
				const drafts =
					this.config.get("MAIL_DRAFT_SYNC_ENABLED", { infer: true }) !==
					"false";
				const results = await Promise.allSettled([
					this.sync.runMailDue(),
					drafts ? this.providerDrafts?.pull() : undefined,
				]);
				if (results.some((result) => result.status === "rejected"))
					this.logger.warn("A mailbox sync task did not complete");
			} else await this.sync.runDue();
		} catch (error) {
			this.logger.error(
				{ message: "Local mailbox sync failed" },
				error instanceof Error ? error.stack : String(error),
			);
		}
	}
}
