import type { Readable } from "node:stream";
import { type Db, Prisma } from "@crm/db";
import {
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { InjectDatabase } from "../database/database.constants";
import { withVerifiedCustomerDocumentDownload } from "./customer-document-download";
import { assertCustomerExportSnapshotAccess } from "./customer-export-snapshot-access";
import { customerExportMaximumBytes } from "./customer-export-storage";

const artifact = z
	.object({
		storageKey: z
			.string()
			.regex(
				/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
			),
		sha256: z.string().regex(/^[0-9a-f]{64}$/),
		byteSize: z.number().int().min(1).max(customerExportMaximumBytes),
	})
	.strict();

@Injectable()
export class CustomerExportArtifactService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async complete(
		root: string,
		jobId: string,
		leaseToken: string,
		raw: z.infer<typeof artifact>,
	) {
		const stored = artifact.parse(raw);
		return withVerifiedCustomerDocumentDownload(
			root,
			stored.storageKey,
			{ sha256: stored.sha256, byteSize: BigInt(stored.byteSize) },
			async () =>
				this.db.$transaction(
					async (transaction) => {
						const tx = transaction as Db;
						const job = await tx.customerExportJob.findFirst({
							where: {
								id: jobId,
								status: "RUNNING",
								leaseToken,
								leaseExpiresAt: { gt: new Date() },
							},
						});
						if (!job) return false;
						await assertCustomerExportSnapshotAccess(tx, job.createdById, job);
						const changed = await tx.customerExportJob.updateMany({
							where: {
								id: jobId,
								status: "RUNNING",
								leaseToken,
								leaseExpiresAt: { gt: new Date() },
								attempts: job.attempts,
							},
							data: {
								status: "COMPLETED",
								leaseToken: null,
								leaseExpiresAt: null,
								resultStorageKey: stored.storageKey,
								resultSha256: stored.sha256,
								resultByteSize: BigInt(stored.byteSize),
								completedAt: new Date(),
							},
						});
						if (changed.count !== 1) return false;
						await tx.accessAudit.create({
							data: {
								actorId: job.createdById,
								action: "customer.export.completed",
								targetId: jobId,
								after: { count: job.total, format: "CSV" },
							},
						});
						return true;
					},
					{
						isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
						timeout: 30000,
					},
				),
		);
	}

	private async authorizedArtifact(userId: string, jobId: string) {
		return this.db.$transaction(
			async (transaction) => {
				const tx = transaction as Db;
				const job = await tx.customerExportJob.findFirst({
					where: { id: jobId, createdById: userId, status: "COMPLETED" },
				});
				if (!job) throw new NotFoundException("可下载的导出任务不存在");
				await assertCustomerExportSnapshotAccess(tx, userId, job);
				if (
					!job.resultStorageKey ||
					!job.resultSha256 ||
					!job.resultByteSize ||
					job.resultByteSize > BigInt(customerExportMaximumBytes)
				)
					throw new ConflictException("导出结果信息无效");
				return {
					storageKey: job.resultStorageKey,
					sha256: job.resultSha256,
					byteSize: job.resultByteSize,
					total: job.total,
					attempts: job.attempts,
				};
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
				timeout: 30000,
			},
		);
	}

	async download<T>(
		root: string,
		userId: string,
		jobId: string,
		consume: (stream: Readable, size: number) => Promise<T>,
		signal?: AbortSignal,
	) {
		const initial = await this.authorizedArtifact(userId, jobId);
		return withVerifiedCustomerDocumentDownload(
			root,
			initial.storageKey,
			initial,
			async (stream, size) => {
				const current = await this.authorizedArtifact(userId, jobId);
				if (
					current.storageKey !== initial.storageKey ||
					current.sha256 !== initial.sha256 ||
					current.byteSize !== initial.byteSize ||
					current.attempts !== initial.attempts ||
					current.total !== initial.total
				)
					throw new ConflictException("导出结果已变化，请重新下载");
				signal?.throwIfAborted();
				return consume(stream, size);
			},
			signal,
		);
	}
}
