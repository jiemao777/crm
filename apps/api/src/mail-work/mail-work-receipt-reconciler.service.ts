import type { Db } from "@crm/db";
import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import {
	type MailWorkReceiptCursor,
	reconcileMailWorkReceipts,
} from "./mail-work-events";

@Injectable()
export class MailWorkReceiptReconciler
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(MailWorkReceiptReconciler.name);
	private timer?: ReturnType<typeof setInterval>;
	private running?: Promise<void>;
	private cursor?: MailWorkReceiptCursor;

	constructor(@InjectDatabase() private readonly db: Db) {}

	onApplicationBootstrap() {
		this.timer = setInterval(() => this.tick(), 10_000);
		this.timer.unref();
		this.tick();
	}

	async onApplicationShutdown() {
		clearInterval(this.timer);
		await this.running;
	}

	private tick() {
		this.running ??= this.run().finally(() => {
			this.running = undefined;
		});
	}

	private async run() {
		try {
			const { next, failed } = await reconcileMailWorkReceipts(
				this.db,
				this.cursor,
			);
			this.cursor = next;
			if (failed)
				this.logger.warn({ operation: "mail.work.receipt_repair", failed });
		} catch {
			this.logger.warn({
				operation: "mail.work.receipt_repair",
				result: "deferred",
			});
		}
	}
}
