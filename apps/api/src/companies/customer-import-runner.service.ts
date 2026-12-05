import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { ZodError } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import {
	assertCompanyAccess,
	assertContactAccess,
	requireWorkspaceRole,
} from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type { customerImportRunInput } from "./customer-import.contracts";
import {
	customerImportJobTarget,
	customerImportTargetContext,
} from "./customer-import-access";
import { customerImportProgress } from "./customer-import-progress";
import { customerImportRecordInput } from "./customer-import-record";
import {
	CustomerImportDuplicateConflict,
	CustomerImportWriterService,
} from "./customer-import-writer.service";

@Injectable()
export class CustomerImportRunnerService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
		@Inject(CustomerImportWriterService)
		private readonly writer: CustomerImportWriterService,
		@Inject(AgentTriggerService) private readonly trigger: AgentTriggerService,
	) {}

	async run(
		userId: string,
		jobId: string,
		confirmation?: z.infer<
			typeof customerImportRunInput
		>["duplicateConfirmation"],
	) {
		await requireWorkspaceRole(this.db, userId);
		const context = await customerImportTargetContext(
			this.db,
			this.access,
			userId,
			await customerImportJobTarget(this.db, userId, jobId),
		);
		const operation = async () => {
			const job = await this.db.customerImportJob.findFirst({
				where: { id: jobId, createdById: userId },
				select: { status: true },
			});
			if (!job) throw new NotFoundException("导入任务不存在");
			if (job.status === "CANCELED")
				throw new ConflictException("导入任务已取消");
			const leaseToken = randomUUID();
			const now = new Date();
			const claimed = await this.db.customerImportJob.updateMany({
				where: {
					id: jobId,
					createdById: userId,
					status: { not: "CANCELED" },
					OR: [{ leaseToken: null }, { leaseExpiresAt: { lt: now } }],
				},
				data: {
					status: "RUNNING",
					leaseToken,
					leaseExpiresAt: new Date(now.getTime() + 60_000),
				},
			});
			if (claimed.count !== 1)
				throw new ConflictException("导入正在执行，请稍后重试");
			try {
				const rows = await this.db.customerImportRow.findMany({
					where: { jobId, status: "PENDING", job: { createdById: userId } },
					orderBy: { recordNumber: "asc" },
					take: 25,
					select: { id: true },
				});
				for (const row of rows) {
					try {
						await this.writer.write(
							userId,
							jobId,
							row.id,
							leaseToken,
							confirmation?.rowId === row.id
								? confirmation.confirmation
								: undefined,
						);
					} catch (error) {
						let message: string;
						if (error instanceof BadRequestException) message = error.message;
						else if (
							error instanceof CustomerImportDuplicateConflict &&
							error.blocked
						)
							message = error.message;
						else if (error instanceof ZodError)
							message = "导入数据快照格式无效";
						else if (
							error instanceof Prisma.PrismaClientKnownRequestError &&
							error.code === "P2002"
						)
							message = "客户域名或联系人邮箱已存在，未覆盖已有记录";
						else throw error;
						await this.markFailed(userId, jobId, row.id, leaseToken, message);
					}
				}
				await this.dispatchEvents(userId, jobId, leaseToken);
				const grouped = await this.db.customerImportRow.groupBy({
					by: ["status"],
					where: { jobId, job: { createdById: userId } },
					_count: { _all: true },
				});
				const count = (status: "PENDING" | "IMPORTED" | "FAILED") =>
					grouped.find((row) => row.status === status)?._count._all ?? 0;
				const progress = customerImportProgress({
					pending: count("PENDING"),
					imported: count("IMPORTED"),
					failed: count("FAILED"),
				});
				const finished = await this.db.customerImportJob.updateMany({
					where: {
						id: jobId,
						createdById: userId,
						status: "RUNNING",
						leaseToken,
					},
					data: { status: progress.status },
				});
				if (finished.count !== 1)
					throw new ConflictException("导入状态已变更，请重新加载");
				const eventsPending = await this.db.customerImportRow.count({
					where: {
						jobId,
						job: { createdById: userId },
						status: "IMPORTED",
						agentEventsDispatched: false,
					},
				});
				return { jobId, ...progress, eventsPending };
			} finally {
				await this.db.customerImportJob.updateMany({
					where: { id: jobId, createdById: userId, leaseToken },
					data: { leaseToken: null, leaseExpiresAt: null },
				});
			}
		};
		return context ? withAccess(context, operation) : operation();
	}

	private async markFailed(
		userId: string,
		jobId: string,
		rowId: string,
		leaseToken: string,
		message: string,
	) {
		await requireWorkspaceRole(this.db, userId);
		const context = await customerImportTargetContext(
			this.db,
			this.access,
			userId,
			await customerImportJobTarget(this.db, userId, jobId),
		);
		const operation = () =>
			this.db.$transaction(async (tx) => {
				const now = new Date();
				const owned = await tx.customerImportJob.updateMany({
					where: {
						id: jobId,
						createdById: userId,
						status: "RUNNING",
						leaseToken,
						leaseExpiresAt: { gt: now },
					},
					data: { leaseExpiresAt: new Date(now.getTime() + 60_000) },
				});
				if (owned.count !== 1) throw new ConflictException("导入租约已失效");
				await tx.customerImportRow.updateMany({
					where: {
						id: rowId,
						jobId,
						status: "PENDING",
						job: { createdById: userId },
					},
					data: { status: "FAILED", errors: [message] },
				});
			});
		return context ? withAccess(context, operation) : operation();
	}

	private async dispatchEvents(
		userId: string,
		jobId: string,
		leaseToken: string,
	) {
		const rows = await this.db.customerImportRow.findMany({
			where: {
				jobId,
				job: { createdById: userId },
				status: "IMPORTED",
				agentEventsDispatched: false,
			},
			take: 25,
			orderBy: { recordNumber: "asc" },
			select: {
				id: true,
				companyId: true,
				contactId: true,
				contactCreated: true,
				data: true,
			},
		});
		for (const row of rows) {
			const companyId = row.companyId;
			if (!companyId) continue;
			await requireWorkspaceRole(this.db, userId);
			const input = customerImportRecordInput.parse(row.data);
			const publicPool = input.importTarget === "PUBLIC";
			const context = await customerImportTargetContext(
				this.db,
				this.access,
				userId,
				input.importTarget,
			);
			const dispatch = async () => {
				const now = new Date();
				const held = await this.db.customerImportJob.updateMany({
					where: {
						id: jobId,
						createdById: userId,
						status: "RUNNING",
						leaseToken,
						leaseExpiresAt: { gt: now },
					},
					data: { leaseExpiresAt: new Date(now.getTime() + 60_000) },
				});
				if (held.count !== 1) throw new ConflictException("导入租约已失效");
				if (publicPool) {
					const company = await this.db.company.findFirst({
						where: {
							id: companyId,
							poolState: "PUBLIC",
							ownerId: null,
							importRow: {
								is: { jobId, job: { is: { createdById: userId } } },
							},
						},
						select: { id: true },
					});
					if (!company)
						throw new NotFoundException("导入公海客户已不存在或移出公海");
				} else await assertCompanyAccess(this.db, userId, companyId);
				if (
					customerImportRecordInput.parse(row.data).groupRootRecordNumber ===
					undefined
				)
					await this.trigger.companyCreated(companyId, "Customer CSV import", {
						requireEnqueue: true,
					});
				const contactId = row.contactId;
				if (row.contactCreated && contactId) {
					await requireWorkspaceRole(this.db, userId);
					const contactContext = await this.access.requestContext(
						userId,
						"contacts.create",
						true,
					);
					const contactDispatch = async () => {
						const renewedAt = new Date();
						const renewed = await this.db.customerImportJob.updateMany({
							where: {
								id: jobId,
								createdById: userId,
								status: "RUNNING",
								leaseToken,
								leaseExpiresAt: { gt: renewedAt },
							},
							data: { leaseExpiresAt: new Date(renewedAt.getTime() + 60_000) },
						});
						if (renewed.count !== 1)
							throw new ConflictException("导入租约已失效");
						if (publicPool) {
							const contact = await this.db.contact.findFirst({
								where: { id: contactId, companyId },
								select: { id: true },
							});
							if (!contact)
								throw new NotFoundException("导入公海联系人已不存在或移出公海");
						} else await assertContactAccess(this.db, userId, contactId);
						await this.trigger.contactCreated(
							contactId,
							"Customer CSV import",
							{ requireEnqueue: true },
						);
					};
					if (publicPool && context) await withAccess(context, contactDispatch);
					else if (contactContext)
						await withAccess(contactContext, contactDispatch);
					else await contactDispatch();
				}
				await this.db.customerImportRow.updateMany({
					where: {
						id: row.id,
						jobId,
						job: { createdById: userId },
						status: "IMPORTED",
					},
					data: { agentEventsDispatched: true },
				});
			};
			if (context) await withAccess(context, dispatch);
			else await dispatch();
		}
	}
}
