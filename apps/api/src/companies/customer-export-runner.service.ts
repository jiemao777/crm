import type { Db } from "@crm/db";
import {
	ForbiddenException,
	Inject,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import { ZodError } from "zod";
import { InjectDatabase } from "../database/database.constants";
import { deleteCustomerDocumentStorage } from "./customer-document-storage";
import { CustomerExportService } from "./customer-export.service";
import { CustomerExportArtifactService } from "./customer-export-artifact.service";
import { CustomerExportLeaseService } from "./customer-export-lease.service";
import { customerExportConfiguration } from "./customer-export-snapshot-access";
import {
	customerExportStorageRoot,
	writeCustomerExport,
} from "./customer-export-storage";

@Injectable()
export class CustomerExportRunnerService {
	private readonly logger = new Logger(CustomerExportRunnerService.name);
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerExportLeaseService)
		private readonly leases: CustomerExportLeaseService,
		@Inject(CustomerExportService)
		private readonly exporter: CustomerExportService,
		@Inject(CustomerExportArtifactService)
		private readonly artifacts: CustomerExportArtifactService,
	) {}

	async run(jobId: string, root = customerExportStorageRoot()) {
		if (!root) return "SKIPPED" as const;
		const lease = await this.leases.claim(jobId);
		if (!lease) return "SKIPPED" as const;
		const cancellation = new AbortController();
		let heartbeat: Promise<void> | null = null;
		const timer = setInterval(() => {
			if (heartbeat) return;
			heartbeat = this.leases
				.renew(jobId, lease.leaseToken)
				.then((held) => {
					if (!held)
						cancellation.abort(new Error("Export lease no longer held"));
				})
				.catch((error: unknown) => cancellation.abort(error))
				.finally(() => {
					heartbeat = null;
				});
		}, 20000);
		const stopHeartbeat = async () => {
			clearInterval(timer);
			await heartbeat;
		};
		let stored: Awaited<ReturnType<typeof writeCustomerExport>> | undefined;
		try {
			const configuration = customerExportConfiguration.parse(
				lease.configuration,
			);
			if (
				!Number.isSafeInteger(lease.total) ||
				lease.total < 1 ||
				lease.total > 100000
			)
				throw new Error("Invalid export snapshot count");
			const batches = async function* (runner: CustomerExportRunnerService) {
				for (let offset = 0; offset < lease.total; offset += 1000) {
					cancellation.signal.throwIfAborted();
					if (!(await runner.leases.renew(jobId, lease.leaseToken)))
						throw new Error("Export lease no longer held");
					const items = await runner.db.customerExportJobItem.findMany({
						where: {
							jobId,
							ordinal: {
								gte: offset,
								lt: Math.min(offset + 1000, lease.total),
							},
						},
						orderBy: { ordinal: "asc" },
						take: 1000,
						select: { ordinal: true, companyId: true },
					});
					if (
						items.length !== Math.min(1000, lease.total - offset) ||
						items.some((item, index) => item.ordinal !== offset + index)
					)
						throw new Error("Invalid export snapshot order");
					const rendered = await runner.exporter.render(
						lease.createdById,
						{
							columns: configuration.columns,
							language: configuration.language,
							ids: items.map((item) => item.companyId),
						},
						"customer.export.batch",
						configuration.customFields,
					);
					if (
						!(await runner.leases.recordBatch(
							jobId,
							lease.leaseToken,
							rendered.sources.map((source, index) => ({
								...source,
								ordinal: offset + index,
							})),
						))
					)
						throw new Error("Export lease no longer held");
					cancellation.signal.throwIfAborted();
					yield rendered;
				}
			};
			stored = await writeCustomerExport(
				root,
				batches(this),
				lease.total,
				cancellation.signal,
			);
			await stopHeartbeat();
			cancellation.signal.throwIfAborted();
			if (!(await this.leases.renew(jobId, lease.leaseToken))) {
				await this.removeUnreferenced(root, stored.storageKey);
				return "SKIPPED" as const;
			}
			if (await this.artifacts.complete(root, jobId, lease.leaseToken, stored))
				return "COMPLETED" as const;
			await this.removeUnreferenced(root, stored.storageKey);
			return "SKIPPED" as const;
		} catch (error) {
			if (stored) {
				this.logger.warn({
					message:
						"Customer export completion unconfirmed; preserving result for reconciliation",
					jobId,
				});
				return "UNCONFIRMED" as const;
			}
			const code =
				error instanceof ZodError
					? "INVALID_INPUT"
					: error instanceof ForbiddenException ||
							error instanceof NotFoundException
						? "ACCESS_DENIED"
						: "EXECUTION_FAILED";
			const failed = await this.leases.fail(jobId, lease.leaseToken, code);
			return failed ? ("FAILED" as const) : ("SKIPPED" as const);
		} finally {
			await stopHeartbeat();
		}
	}

	private async removeUnreferenced(root: string, storageKey: string) {
		if (
			(await this.db.customerExportJob.count({
				where: { resultStorageKey: storageKey },
			})) === 0
		)
			await deleteCustomerDocumentStorage(root, storageKey);
	}
}
