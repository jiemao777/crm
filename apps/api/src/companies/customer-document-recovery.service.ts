import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
} from "@nestjs/common";
import { inspectCustomerDocumentStagingPages } from "./customer-document-staging-inspection";
import { customerDocumentStorageRoot } from "./customer-document-storage";
import { CustomerDocumentsService } from "./customer-documents.service";

@Injectable()
export class CustomerDocumentRecoveryService
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(CustomerDocumentRecoveryService.name);
	private timer?: ReturnType<typeof setInterval>;
	private pending?: Promise<void>;
	private stopping = false;
	private cursor?: string;
	private lastStagingInspection = 0;
	private staging?: ReturnType<typeof inspectCustomerDocumentStagingPages>;
	private stagingRoot?: string;
	private referenceCursor?: string;
	private lastReferenceInspection = 0;
	constructor(private readonly documents: CustomerDocumentsService) {}
	onApplicationBootstrap() {
		if (!customerDocumentStorageRoot()) return;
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
	private async run() {
		const root = customerDocumentStorageRoot();
		const now = Date.now();
		if (root !== this.stagingRoot && this.staging) {
			await this.staging.return();
			this.staging = undefined;
		}
		if (
			root &&
			(this.staging || now - this.lastStagingInspection >= 60 * 60 * 1000)
		) {
			try {
				this.staging ??= inspectCustomerDocumentStagingPages(
					root,
					now,
					1000,
					24 * 60 * 60 * 1000,
					(keys) => this.documents.countUnreferencedStorage(keys),
				);
				this.stagingRoot = root;
				const page = await this.staging.next();
				const result = page.done ? undefined : page.value;
				if (!result?.truncated) {
					await this.staging.return();
					this.staging = undefined;
					this.lastStagingInspection = now;
				}
				if (
					result &&
					!result.truncated &&
					(result.staleCount || result.unreferencedCount)
				)
					this.logger.warn({
						message: "Customer document staging requires reconciliation",
						...result,
					});
			} catch (error) {
				await this.staging?.return();
				this.staging = undefined;
				this.logger.error(
					{ message: "Customer document staging inspection failed" },
					error instanceof Error ? error.stack : String(error),
				);
			}
		}
		if (
			root &&
			(this.referenceCursor ||
				now - this.lastReferenceInspection >= 60 * 60 * 1000)
		) {
			try {
				const result = await this.documents.inspectReadyStorage(
					root,
					this.referenceCursor,
				);
				this.referenceCursor = result.nextCursor ?? undefined;
				if (!this.referenceCursor) this.lastReferenceInspection = now;
				if (result.missingCount || result.invalidCount || result.detachedCount)
					this.logger.warn({
						message: "Ready customer documents have storage inconsistencies",
						scanned: result.scanned,
						missingCount: result.missingCount,
						invalidCount: result.invalidCount,
						detachedCount: result.detachedCount,
					});
			} catch (error) {
				this.logger.error(
					{ message: "Customer document reference inspection failed" },
					error instanceof Error ? error.stack : String(error),
				);
			}
		}
		try {
			const result = await this.documents.recoverPendingDeletions(this.cursor);
			this.cursor = result.nextCursor ?? undefined;
			if (result.failed.length)
				this.logger.warn({
					message: "Customer document deletion recovery has pending failures",
					failedCount: result.failed.length,
				});
		} catch (error) {
			this.logger.error(
				{ message: "Customer document deletion recovery failed" },
				error instanceof Error ? error.stack : String(error),
			);
		}
	}
	async onApplicationShutdown() {
		this.stopping = true;
		if (this.timer) clearInterval(this.timer);
		await this.pending;
		await this.staging?.return();
		this.staging = undefined;
	}
}
