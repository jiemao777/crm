import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { ConflictException, Injectable } from "@nestjs/common";
import { z } from "zod";
import { InjectDatabase } from "../database/database.constants";

const failureCode = z.enum([
	"INVALID_INPUT",
	"ACCESS_DENIED",
	"STORAGE_FAILED",
	"EXECUTION_FAILED",
	"RETRY_LIMIT",
]);
const duration = 60000;
const maximumAttempts = 3;
const renderSources = z
	.array(
		z
			.object({
				ordinal: z.number().int().min(0).max(99999),
				companyId: z.string().trim().min(1).max(100),
				primaryContactId: z.string().trim().min(1).max(100).nullable(),
			})
			.strict(),
	)
	.min(1)
	.max(1000)
	.refine(
		(sources) =>
			new Set(sources.map((source) => source.ordinal)).size === sources.length,
		"Duplicate export source ordinal",
	);

function leaseTime(now: Date) {
	if (!Number.isFinite(now.getTime()))
		throw new Error("Invalid export lease time");
	return new Date(now.getTime() + duration);
}

@Injectable()
export class CustomerExportLeaseService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async recordBatch(
		jobId: string,
		leaseToken: string,
		raw: z.infer<typeof renderSources>,
	) {
		const sources = renderSources.parse(raw);
		const now = new Date();
		return this.db.$transaction(
			async (tx) => {
				const held = await tx.customerExportJob.updateMany({
					where: {
						id: jobId,
						status: "RUNNING",
						leaseToken,
						leaseExpiresAt: { gt: now },
					},
					data: { leaseExpiresAt: leaseTime(now) },
				});
				if (held.count !== 1) return false;
				const job = await tx.customerExportJob.findUniqueOrThrow({
					where: { id: jobId },
					select: { attempts: true },
				});
				const updated = await tx.$executeRaw(Prisma.sql`
				UPDATE "customerExportJobItem" AS item
				SET "renderedAttempt" = ${job.attempts}, "primaryContactId" = source."primaryContactId"
				FROM (VALUES ${Prisma.join(sources.map((source) => Prisma.sql`(${source.ordinal}::integer, ${source.companyId}::text, ${source.primaryContactId}::text)`))}) AS source("ordinal", "companyId", "primaryContactId")
				WHERE item."jobId" = ${jobId} AND item."ordinal" = source."ordinal" AND item."companyId" = source."companyId"
			`);
				if (updated !== sources.length)
					throw new ConflictException("导出客户快照已变化");
				return true;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
		);
	}

	async claim(jobId: string, now = new Date()) {
		const leaseExpiresAt = leaseTime(now);
		const leaseToken = randomUUID();
		return this.db.$transaction(
			async (tx) => {
				const available: Prisma.CustomerExportJobWhereInput = {
					id: jobId,
					OR: [
						{ status: "QUEUED" },
						{ status: "RUNNING", leaseExpiresAt: { lte: now } },
					],
				};
				const exhausted = await tx.customerExportJob.updateMany({
					where: { ...available, attempts: { gte: maximumAttempts } },
					data: {
						status: "FAILED",
						failureCode: "RETRY_LIMIT",
						leaseToken: null,
						leaseExpiresAt: null,
					},
				});
				if (exhausted.count === 1) {
					const job = await tx.customerExportJob.findUniqueOrThrow({
						where: { id: jobId },
						select: { createdById: true },
					});
					await tx.accessAudit.create({
						data: {
							actorId: job.createdById,
							action: "customer.export.failed",
							targetId: jobId,
							after: { code: "RETRY_LIMIT" },
						},
					});
					return null;
				}
				const claimed = await tx.customerExportJob.updateMany({
					where: { ...available, attempts: { lt: maximumAttempts } },
					data: {
						status: "RUNNING",
						leaseToken,
						leaseExpiresAt,
						attempts: { increment: 1 },
					},
				});
				if (claimed.count !== 1) return null;
				const job = await tx.customerExportJob.findUniqueOrThrow({
					where: { id: jobId },
					select: {
						id: true,
						createdById: true,
						configuration: true,
						total: true,
						attempts: true,
					},
				});
				await tx.accessAudit.create({
					data: {
						actorId: job.createdById,
						action: "customer.export.claim",
						targetId: jobId,
						after: { attempt: job.attempts },
					},
				});
				return { ...job, leaseToken, leaseExpiresAt };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
		);
	}

	async renew(jobId: string, leaseToken: string, now = new Date()) {
		const leaseExpiresAt = leaseTime(now);
		const renewed = await this.db.customerExportJob.updateMany({
			where: {
				id: jobId,
				status: "RUNNING",
				leaseToken,
				leaseExpiresAt: { gt: now },
			},
			data: { leaseExpiresAt },
		});
		return renewed.count === 1;
	}

	async fail(
		jobId: string,
		leaseToken: string,
		code: z.infer<typeof failureCode>,
		now = new Date(),
	) {
		leaseTime(now);
		code = failureCode.parse(code);
		return this.db.$transaction(
			async (tx) => {
				const changed = await tx.customerExportJob.updateMany({
					where: {
						id: jobId,
						status: "RUNNING",
						leaseToken,
						leaseExpiresAt: { gt: now },
					},
					data: {
						status: "FAILED",
						failureCode: code,
						leaseToken: null,
						leaseExpiresAt: null,
					},
				});
				if (changed.count !== 1) return false;
				const job = await tx.customerExportJob.findUniqueOrThrow({
					where: { id: jobId },
					select: { createdById: true },
				});
				await tx.accessAudit.create({
					data: {
						actorId: job.createdById,
						action: "customer.export.failed",
						targetId: jobId,
						after: { code },
					},
				});
				return true;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
		);
	}
}
