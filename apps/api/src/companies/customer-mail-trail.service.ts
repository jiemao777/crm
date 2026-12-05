import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerActivityMailScope } from "@crm/db/customer-activity-mail";
import { readCustomerDuplicateScope } from "@crm/db/customer-duplicate-check";
import { ownMailMessages, readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { listCustomerMailTips } from "./customer-mail-tips";
import { listCustomerUnopenedMailTips } from "./customer-mail-unopened-tips";

@Injectable()
export class CustomerMailTrailService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	private async authorize(client: Db, companyId: string, userId: string) {
		const role = await requireWorkspaceRole(client, userId);
		const access = new AccessService(client);
		await access.assertMailbox(userId, userId, "read");
		const [company] = await client.$queryRaw<
			{
				id: string;
				poolState: "PRIVATE" | "PUBLIC";
				poolGroupId: string | null;
			}[]
		>`SELECT id, "poolState", "poolGroupId" FROM company WHERE id = ${companyId} AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = company.id)`;
		if (!company) throw new NotFoundException("客户不存在");
		if (company.poolState === "PUBLIC") {
			const permission = await access.effective(userId);
			if (
				permission.enabled
					? !grantScopes(permission.grants, "customer_pool", "read").includes(
							"all",
						)
					: role !== "owner" && role !== "admin"
			)
				throw new ForbiddenException("没有读取公海客户的权限");
			const organization = await readCustomerDuplicateScope(client);
			if (
				organization.activeDuplicateScope === "POOL_GROUP" &&
				(!company.poolGroupId ||
					!(await client.customerPoolGroupMember.findUnique({
						where: { groupId_userId: { groupId: company.poolGroupId, userId } },
						select: { userId: true },
					})))
			)
				throw new NotFoundException("客户不存在或不可见");
		} else if (
			!(await client.company.findFirst({
				where: { id: companyId, AND: [await access.scope(userId, "company")] },
				select: { id: true },
			}))
		)
			throw new NotFoundException("客户不存在或不可见");
		return company;
	}

	private async scoped<T>(
		companyId: string,
		userId: string,
		operation: () => Promise<T>,
	) {
		const company = await this.authorize(this.db, companyId, userId);
		const context = currentAccess();
		const boundary = {
			Company: { id: companyId, poolState: company.poolState },
			Contact: { OR: [{ companyId }, { companyId: null }] },
			EmailThread: { companyId },
			EmailMessage:
				company.poolState === "PUBLIC"
					? ownMailMessages(userId)
					: readableMailMessages(userId),
		};
		return withAccess(
			{
				userId,
				grants: context?.grants ?? [],
				...context,
				scopes: { ...context?.scopes, ...boundary },
				readScopes: { ...context?.readScopes, ...boundary },
				writeScopes: {
					...context?.writeScopes,
					Company: { id: { in: [] } },
					Contact: { id: { in: [] } },
				},
			},
			operation,
		);
	}
	private async eligible(
		client: Db,
		companyId: string,
		userId: string,
	): Promise<Prisma.EmailMessageWhereInput> {
		const company = await this.authorize(client, companyId, userId);
		const scope =
			company.poolState === "PUBLIC"
				? ownMailMessages(userId)
				: {
						AND: [
							readableMailMessages(userId),
							(await customerActivityMailScope(client, { companyId })) ?? {},
						],
					};
		return {
			deletedAt: null,
			AND: [scope],
			thread: {
				companyId,
				dealId: null,
				OR: [{ activity: null }, { activity: { dealId: null } }],
				AND: [
					{
						OR: [
							{ contactId: null },
							{ contact: { companyId: null } },
							{ contact: { companyId } },
						],
					},
				],
			},
		};
	}
	async status(companyId: string, userId: string) {
		return this.scoped(companyId, userId, async () => {
			const row = await this.db.customerMailTrailRebuild.findUnique({
				where: { companyId_userId: { companyId, userId } },
			});
			return {
				status: row?.status ?? "IDLE",
				retryable:
					row?.status === "QUEUED" ||
					(row?.status === "RUNNING" &&
						!!row.startedAt &&
						row.startedAt.getTime() < Date.now() - 60_000),
				messageCount: row?.messageCount ?? 0,
				error: row?.error ?? null,
				completedAt: row?.completedAt?.toISOString() ?? null,
			};
		});
	}
	private async authorizeTips(companyId: string, userId: string) {
		const company = await this.authorize(this.db, companyId, userId);
		if (company.poolState === "PUBLIC") {
			const settings = await this.db.customerPoolSettings.findUnique({
				where: { id: WORKSPACE_ID },
				select: { showContactsInPool: true },
			});
			if (!settings?.showContactsInPool)
				throw new ForbiddenException("公海联系人已隐藏，不能读取邮件 Tips");
		}
	}
	async unopenedTips(companyId: string, userId: string, cursor?: string) {
		return this.scoped(companyId, userId, async () => {
			await this.authorizeTips(companyId, userId);
			return listCustomerUnopenedMailTips(this.db, companyId, userId, cursor);
		});
	}
	async tips(companyId: string, userId: string, cursor?: string) {
		return this.scoped(companyId, userId, async () => {
			await this.authorizeTips(companyId, userId);
			return listCustomerMailTips(
				this.db,
				companyId,
				userId,
				await this.eligible(this.db, companyId, userId),
				cursor,
			);
		});
	}
	async rebuild(companyId: string, userId: string) {
		return this.scoped(companyId, userId, async () => {
			const runStarted = new Date();
			const runToken = randomUUID();
			await this.db.customerMailTrailRebuild.upsert({
				where: { companyId_userId: { companyId, userId } },
				create: { companyId, userId, status: "QUEUED" },
				update: { status: "QUEUED", error: null },
			});
			await this.db.customerMailTrailRebuild.update({
				where: { companyId_userId: { companyId, userId } },
				data: {
					status: "RUNNING",
					runToken,
					startedAt: runStarted,
					completedAt: null,
				},
			});
			try {
				await this.db.$transaction(
					async (tx) => {
						await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`customer-mail-trail:${companyId}:${userId}`}, 0))`;
						await this.authorize(tx as Db, companyId, userId);
						const messages = await tx.emailMessage.findMany({
							where: await this.eligible(tx as Db, companyId, userId),
							select: { id: true },
						});
						await tx.customerMailTrailEntry.deleteMany({
							where: { companyId, userId },
						});
						if (messages.length)
							await tx.customerMailTrailEntry.createMany({
								data: messages.map((message) => ({
									companyId,
									userId,
									messageId: message.id,
								})),
								skipDuplicates: true,
							});
						await tx.customerMailTrailRebuild.updateMany({
							where: { companyId, userId, runToken },
							data: {
								status: "COMPLETE",
								messageCount: messages.length,
								completedAt: new Date(),
							},
						});
					},
					{ timeout: 30000 },
				);
			} catch (error) {
				await this.db.customerMailTrailRebuild.updateMany({
					where: { companyId, userId, runToken },
					data: {
						status: "FAILED",
						error: "邮件动态重建失败，可重新执行",
						completedAt: new Date(),
					},
				});
				throw error;
			}
			return this.status(companyId, userId);
		});
	}
	async list(
		companyId: string,
		userId: string,
		page: number,
		pageSize: number,
	) {
		return this.scoped(companyId, userId, async () => {
			const entries = await this.db.customerMailTrailEntry.findMany({
				where: { companyId, userId },
				select: { messageId: true },
			});
			const where: Prisma.EmailMessageWhereInput = {
				...(await this.eligible(this.db, companyId, userId)),
				id: { in: entries.map((entry) => entry.messageId) },
			};
			const [rows, total] = await Promise.all([
				this.db.emailMessage.findMany({
					where,
					orderBy: [{ sentAt: "desc" }, { id: "desc" }],
					skip: (page - 1) * pageSize,
					take: pageSize,
					select: {
						id: true,
						threadId: true,
						subject: true,
						snippet: true,
						sentAt: true,
						direction: true,
					},
				}),
				this.db.emailMessage.count({ where }),
			]);
			return {
				rows: rows.map((row) => ({ ...row, sentAt: row.sentAt.toISOString() })),
				total,
			};
		});
	}
}
