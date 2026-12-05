import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { CustomerFieldAccessService } from "../access/customer-field-access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerExportFilteredScope } from "./customer-export-filtered-scope";
import {
	customerExportFilteredPreviewInput,
	customerExportFilteredStartInput,
	customerExportJobHistoryInput,
	customerExportJobIdInput,
	customerExportJobStartInput,
} from "./customer-export-jobs.contracts";
import { customerExportCapabilities } from "./customer-export-storage";
import {
	exportCustomFields,
	visibleTransferFields,
} from "./customer-field-transfer";

const summary = {
	id: true,
	name: true,
	status: true,
	total: true,
	attempts: true,
	failureCode: true,
	createdAt: true,
	updatedAt: true,
	completedAt: true,
} satisfies Prisma.CustomerExportJobSelect;

@Injectable()
export class CustomerExportJobsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async capabilities(userId: string) {
		await this.authorize(this.db, userId);
		return {
			...customerExportCapabilities(),
			customFields: await visibleTransferFields(this.db),
		};
	}

	private async authorize(tx: Db, userId: string) {
		await requireWorkspaceRole(tx, userId);
		const access = new AccessService(tx);
		await access.assert(userId, "company", "read");
		await access.assert(userId, "company", "export");
		return access;
	}

	async previewFiltered(
		userId: string,
		raw: z.infer<typeof customerExportFilteredPreviewInput>,
	) {
		const input = customerExportFilteredPreviewInput.parse(raw);
		return this.db.$transaction(
			async (transaction) => {
				const tx = transaction as Db;
				const access = await this.authorize(tx, userId);
				const scope = await customerExportFilteredScope(
					tx,
					userId,
					input.filters,
				);
				const count = await tx.company.count({
					where: {
						AND: [
							scope,
							await access.scope(userId, "company", "read"),
							await access.scope(userId, "company", "export"),
						],
					},
				});
				return { count, maximum: 100000 };
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
				timeout: 30000,
			},
		);
	}

	async startFiltered(
		userId: string,
		raw: z.infer<typeof customerExportFilteredStartInput>,
	) {
		const input = customerExportFilteredStartInput.parse(raw);
		const configuration = {
			columns: input.columns ?? [
				"name",
				"country",
				"industry",
				"website",
				"phone",
			],
			language: input.language ?? "zh",
			filters: input.filters,
		};
		const inputHash = createHash("sha256")
			.update(
				JSON.stringify({
					kind: "FILTERED",
					name: input.name,
					configuration,
					expectedCount: input.expectedCount,
				}),
			)
			.digest("hex");
		const operation = () =>
			this.db.$transaction(
				async (transaction) => {
					const tx = transaction as Db;
					const access = await this.authorize(tx, userId);
					const existing = await tx.customerExportJob.findUnique({
						where: {
							createdById_requestId: {
								createdById: userId,
								requestId: input.requestId,
							},
						},
						select: { ...summary, inputHash: true },
					});
					if (existing) {
						if (existing.inputHash !== inputHash)
							throw new ConflictException("请求编号已用于不同的导出内容");
						const { inputHash: ignored, ...result } = existing;
						return result;
					}
					if (
						configuration.columns.some((column) =>
							column.startsWith("primaryContact"),
						)
					) {
						await access.assert(userId, "contact", "read");
						await access.assert(userId, "contact", "export");
					}
					const scope = await customerExportFilteredScope(
						tx,
						userId,
						input.filters,
					);
					const where = {
						AND: [
							scope,
							await access.scope(userId, "company", "read"),
							await access.scope(userId, "company", "export"),
						],
					};
					const count = await tx.company.count({ where });
					if (count === 0)
						throw new BadRequestException("当前条件没有可导出的客户");
					if (count > 100000)
						throw new BadRequestException(
							"筛选结果超过单次后台导出上限，请缩小范围",
						);
					if (count !== input.expectedCount)
						throw new ConflictException("可导出客户数量已变化，请重新预览");
					await new CustomerFieldAccessService(tx).assertExport(
						userId,
						(await tx.company.findMany({ where, select: { id: true } })).map(
							(row) => row.id,
						),
						configuration.columns,
					);
					const customFields = await exportCustomFields(
						tx,
						configuration.columns,
					);
					const job = await tx.customerExportJob.create({
						data: {
							createdById: userId,
							requestId: input.requestId,
							inputHash,
							name: input.name,
							configuration: {
								...configuration,
								...(customFields.length ? { customFields } : {}),
							},
							total: count,
						},
						select: summary,
					});
					let afterId: string | undefined;
					for (let offset = 0; offset < count; offset += 1000) {
						const rows = await tx.company.findMany({
							where: {
								AND: [where, ...(afterId ? [{ id: { gt: afterId } }] : [])],
							},
							orderBy: { id: "asc" },
							take: Math.min(1000, count - offset),
							select: { id: true },
						});
						if (rows.length !== Math.min(1000, count - offset))
							throw new ConflictException("可导出客户快照已变化，请重新预览");
						await tx.customerExportJobItem.createMany({
							data: rows.map((row, index) => ({
								jobId: job.id,
								companyId: row.id,
								ordinal: offset + index,
							})),
						});
						afterId = rows.at(-1)?.id;
					}
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer.export.queue",
							targetId: job.id,
							after: { count, format: "CSV", selection: "FILTERED" },
						},
					});
					return job;
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					timeout: 30000,
				},
			);
		try {
			return await operation();
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				(error.code === "P2002" || error.code === "P2034")
			)
				return operation();
			throw error;
		}
	}

	async start(
		userId: string,
		raw: z.infer<typeof customerExportJobStartInput>,
	) {
		const input = customerExportJobStartInput.parse(raw);
		const configuration = {
			columns: input.columns ?? [
				"name",
				"country",
				"industry",
				"website",
				"phone",
			],
			language: input.language ?? "zh",
		};
		const inputHash = createHash("sha256")
			.update(
				JSON.stringify({ name: input.name, configuration, ids: input.ids }),
			)
			.digest("hex");
		const operation = () =>
			this.db.$transaction(
				async (transaction) => {
					const tx = transaction as Db;
					const access = await this.authorize(tx, userId);
					const existing = await tx.customerExportJob.findUnique({
						where: {
							createdById_requestId: {
								createdById: userId,
								requestId: input.requestId,
							},
						},
						select: { ...summary, inputHash: true },
					});
					if (existing) {
						if (existing.inputHash !== inputHash)
							throw new ConflictException("请求编号已用于不同的导出内容");
						const { inputHash: ignored, ...result } = existing;
						return result;
					}
					if (
						configuration.columns.some((column) =>
							column.startsWith("primaryContact"),
						)
					) {
						await access.assert(userId, "contact", "read");
						await access.assert(userId, "contact", "export");
					}
					const readable = await access.scope(userId, "company", "read");
					const exportable = await access.scope(userId, "company", "export");
					for (let offset = 0; offset < input.ids.length; offset += 1000) {
						const ids = input.ids.slice(offset, offset + 1000);
						await new CustomerFieldAccessService(tx).assertExport(
							userId,
							ids,
							configuration.columns,
						);
						const count = await tx.company.count({
							where: { AND: [{ id: { in: ids } }, readable, exportable] },
						});
						if (count !== ids.length)
							throw new NotFoundException("所选客户不存在或无读取／导出权限");
					}
					const customFields = await exportCustomFields(
						tx,
						configuration.columns,
					);
					const job = await tx.customerExportJob.create({
						data: {
							createdById: userId,
							requestId: input.requestId,
							inputHash,
							name: input.name,
							configuration: {
								...configuration,
								...(customFields.length ? { customFields } : {}),
							},
							total: input.ids.length,
						},
						select: summary,
					});
					for (let offset = 0; offset < input.ids.length; offset += 1000) {
						await tx.customerExportJobItem.createMany({
							data: input.ids
								.slice(offset, offset + 1000)
								.map((companyId, index) => ({
									jobId: job.id,
									companyId,
									ordinal: offset + index,
								})),
						});
					}
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer.export.queue",
							targetId: job.id,
							after: { count: job.total, format: "CSV" },
						},
					});
					return job;
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					timeout: 30000,
				},
			);
		try {
			return await operation();
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				(error.code === "P2002" || error.code === "P2034")
			)
				return operation();
			throw error;
		}
	}

	async history(
		userId: string,
		raw: z.infer<typeof customerExportJobHistoryInput>,
	) {
		const input = customerExportJobHistoryInput.parse(raw);
		return this.db.$transaction(
			async (transaction) => {
				const tx = transaction as Db;
				await this.authorize(tx, userId);
				const where = { createdById: userId };
				const rows = await tx.customerExportJob.findMany({
					where,
					select: { ...summary, createdBy: { select: { name: true } } },
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
					skip: (input.page - 1) * input.limit,
					take: input.limit,
				});
				const total = await tx.customerExportJob.count({ where });
				return {
					rows: rows.map(({ createdBy, ...row }) => ({
						...row,
						operator: createdBy.name,
					})),
					total,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async job(userId: string, raw: z.infer<typeof customerExportJobIdInput>) {
		const input = customerExportJobIdInput.parse(raw);
		return this.db.$transaction(
			async (transaction) => {
				const tx = transaction as Db;
				await this.authorize(tx, userId);
				const job = await tx.customerExportJob.findFirst({
					where: { id: input.jobId, createdById: userId },
					select: summary,
				});
				if (!job) throw new NotFoundException("导出任务不存在");
				return job;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async cancel(userId: string, raw: z.infer<typeof customerExportJobIdInput>) {
		const input = customerExportJobIdInput.parse(raw);
		return this.db.$transaction(
			async (transaction) => {
				const tx = transaction as Db;
				await requireWorkspaceRole(tx, userId);
				const job = await tx.customerExportJob.findFirst({
					where: { id: input.jobId, createdById: userId },
					select: summary,
				});
				if (!job) throw new NotFoundException("导出任务不存在");
				if (job.status === "CANCELED") return job;
				if (job.status !== "QUEUED" && job.status !== "RUNNING")
					throw new ConflictException("已结束的导出任务不能取消");
				const changed = await tx.customerExportJob.updateMany({
					where: {
						id: job.id,
						createdById: userId,
						status: { in: ["QUEUED", "RUNNING"] },
					},
					data: { status: "CANCELED", leaseToken: null, leaseExpiresAt: null },
				});
				if (changed.count !== 1)
					throw new ConflictException("导出任务状态已变化，请刷新");
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer.export.cancel",
						targetId: job.id,
						after: { status: "CANCELED" },
					},
				});
				return tx.customerExportJob.findUniqueOrThrow({
					where: { id: job.id },
					select: summary,
				});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
