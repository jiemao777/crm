import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
} from "@crm/db/customer-capacity";
import {
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerFollowers,
	customerFollowingMembersSelect,
} from "./customer-followers";

export const customerFollowingExitInput = z
	.object({
		companyId: z.string().min(1).max(100),
		version: z.number().int().nonnegative(),
		requestId: z.uuid(),
		targetUserId: z.string().min(1).max(100).optional(),
	})
	.strict();
const exitResult = z.object({
	companyId: z.string(),
	followingVersion: z.number().int().nonnegative(),
	poolState: z.enum(["PRIVATE", "PUBLIC"]),
	ownerId: z.string().nullable(),
	remaining: z.number().int().nonnegative(),
});

export const customerFollowingShareInput = z
	.object({
		companyId: z.string().min(1).max(100),
		version: z.number().int().nonnegative(),
		requestId: z.uuid(),
		targetUserId: z.string().min(1).max(100),
		sharing: z
			.object({ orders: z.boolean(), mail: z.boolean(), calendar: z.boolean() })
			.strict()
			.default({ orders: false, mail: false, calendar: false }),
	})
	.strict();
export const customerFollowingTargetsInput = z
	.object({
		companyId: z.string().min(1).max(100),
		q: z.string().trim().max(100).default(""),
	})
	.strict();
const shareResult = z.object({
	companyId: z.string(),
	followingVersion: z.number().int().nonnegative(),
	targetUserId: z.string(),
	added: z.boolean(),
});

@Injectable()
export class CustomerFollowingMembersService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	async shareTargets(
		userId: string,
		raw: z.input<typeof customerFollowingTargetsInput>,
	) {
		const input = customerFollowingTargetsInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const access = new AccessService(tx as Db);
				const role = await requireWorkspaceRole(tx as Db, userId);
				const permission = await access.assert(userId, "company", "share");
				if (!permission.enabled && role !== "owner" && role !== "admin")
					throw new ForbiddenException("需要配置客户共享权限");
				await access.assert(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						recycleEntry: { is: null },
						AND: [
							await access.scope(userId, "company", "read"),
							await access.scope(userId, "company", "share", true),
						],
					},
					select: {
						ownerId: true,
						customerType: true,
						followingMembers: { select: { userId: true } },
					},
				});
				if (!company) throw new ForbiddenException("没有该客户的共享权限");
				if (company.customerType === "LEAD")
					throw new ConflictException("线索不支持多个跟进人");
				const existing = company.followingMembers.map(
					(member) => member.userId,
				);
				if (company.ownerId) existing.push(company.ownerId);
				return tx.user.findMany({
					where: {
						id: { notIn: existing },
						disabledAt: null,
						members: {
							some: {
								organizationId: WORKSPACE_ID,
								role: { in: ["owner", "admin", "member"] },
							},
						},
						...(input.q
							? { name: { contains: input.q, mode: "insensitive" as const } }
							: {}),
					},
					select: { id: true, name: true },
					orderBy: [{ name: "asc" }, { id: "asc" }],
					take: 20,
				});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
	async share(
		userId: string,
		raw: z.input<typeof customerFollowingShareInput>,
	) {
		const input = customerFollowingShareInput.parse(raw);
		const { sharing, ...legacyInput } = input;
		const requestHash = createHash("sha256")
			.update(
				JSON.stringify(
					sharing.orders || sharing.mail || sharing.calendar
						? input
						: legacyInput,
				),
			)
			.digest("hex");
		const auditId = `following-share-${createHash("sha256").update(`${userId}:${input.requestId}`).digest("hex")}`;
		try {
			return await this.db.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					const access = new AccessService(tx as Db);
					const role = await requireWorkspaceRole(tx as Db, userId);
					const permission = await access.assert(userId, "company", "share");
					if (!permission.enabled && role !== "owner" && role !== "admin")
						throw new ForbiddenException("需要配置客户共享权限");
					await access.assert(userId, "company", "read");
					const receipt = await tx.accessAudit.findUnique({
						where: { id: auditId },
					});
					if (receipt) {
						const stored = z
							.object({ requestHash: z.string(), result: shareResult })
							.parse(receipt.after);
						if (
							receipt.actorId !== userId ||
							stored.requestHash !== requestHash
						)
							throw new ConflictException("同一请求编号已用于其他操作");
						return stored.result;
					}
					if (
						!(await customerTaskIsActive(
							tx,
							{ companyId: input.companyId },
							true,
						))
					)
						throw new ForbiddenException("客户不存在或不可操作");
					const company = await tx.company.findFirst({
						where: {
							id: input.companyId,
							poolState: "PRIVATE",
							recycleEntry: { is: null },
							AND: [
								await access.scope(userId, "company", "read"),
								await access.scope(userId, "company", "share", true),
							],
						},
						select: {
							id: true,
							ownerId: true,
							customerType: true,
							followingVersion: true,
							followingMembers: { select: { userId: true } },
						},
					});
					if (!company) throw new ForbiddenException("没有该客户的共享权限");
					if (company.customerType === "LEAD")
						throw new ConflictException("线索不支持多个跟进人");
					if (company.followingVersion !== input.version)
						throw new ConflictException("跟进人已变化，请刷新后重试");
					await requireWorkspaceRole(tx as Db, input.targetUserId);
					const sourceContext =
						input.sharing.orders || input.sharing.calendar
							? await access.requestContext(
									userId,
									"companies.shareFollowingMember",
									true,
								)
							: null;
					if (input.sharing.mail) {
						const [total] = await tx.$queryRaw<
							{ count: bigint }[]
						>`SELECT COUNT(*)::bigint AS count FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${company.id}`;
						const readable = await tx.emailMessage.count({
							where: {
								thread: { companyId: company.id },
								AND: [readableMailMessages(userId)],
							},
						});
						if (!total || total.count !== BigInt(readable))
							throw new ForbiddenException("没有共享该客户全部邮件的权限");
					}
					if (input.sharing.orders) {
						const [total] = await tx.$queryRaw<
							{ count: bigint }[]
						>`SELECT COUNT(*)::bigint AS count FROM "salesOrder" WHERE "companyId"=${company.id} AND "legacySource" IS NULL`;
						const readable = await tx.salesOrder.count({
							where: {
								companyId: company.id,
								legacySource: null,
								AND: [
									(sourceContext?.scopes.SalesOrder ??
										{}) as Prisma.SalesOrderWhereInput,
								],
							},
						});
						if (!total || total.count !== BigInt(readable))
							throw new ForbiddenException("没有共享该客户全部订单的权限");
					}
					if (input.sharing.calendar) {
						const [total] = await tx.$queryRaw<
							{ count: bigint }[]
						>`SELECT COUNT(*)::bigint AS count FROM "calendarEvent" WHERE "companyId"=${company.id}`;
						const readable = await tx.calendarEvent.count({
							where: {
								companyId: company.id,
								AND: [
									(sourceContext?.scopes.CalendarEvent ??
										{}) as Prisma.CalendarEventWhereInput,
								],
							},
						});
						if (!total || total.count !== BigInt(readable))
							throw new ForbiddenException("没有共享该客户全部日程的权限");
					}
					const existing =
						company.ownerId === input.targetUserId ||
						company.followingMembers.some(
							(member) => member.userId === input.targetUserId,
						);
					if (!existing)
						await assertCustomerCapacityAvailable(tx, input.targetUserId);
					if (!existing) {
						const updated = await tx.company.updateMany({
							where: {
								id: company.id,
								poolState: "PRIVATE",
								followingVersion: input.version,
							},
							data: { followingVersion: { increment: 1 } },
						});
						if (updated.count !== 1)
							throw new ConflictException("跟进人已变化，请刷新后重试");
						await tx.customerFollower.create({
							data: {
								companyId: company.id,
								userId: input.targetUserId,
								grantedById: userId,
							},
						});
					}
					await assertStoredCustomerPoolOwnership(tx, company.id);
					for (const kind of ["ORDERS", "MAIL", "CALENDAR"] as const) {
						const selected =
							kind === "ORDERS"
								? input.sharing.orders
								: kind === "MAIL"
									? input.sharing.mail
									: input.sharing.calendar;
						if (selected)
							await tx.customerResourceShare.upsert({
								where: {
									companyId_recipientId_kind: {
										companyId: company.id,
										recipientId: input.targetUserId,
										kind,
									},
								},
								create: {
									companyId: company.id,
									recipientId: input.targetUserId,
									kind,
									grantedById: userId,
								},
								update: { grantedById: userId, version: { increment: 1 } },
							});
					}
					const result = {
						companyId: company.id,
						followingVersion: company.followingVersion + (existing ? 0 : 1),
						targetUserId: input.targetUserId,
						added: !existing,
					};
					await tx.accessAudit.create({
						data: {
							id: auditId,
							actorId: userId,
							action: "customer.following.share",
							targetId: company.id,
							before: { followingVersion: company.followingVersion },
							after: { requestHash, result },
						},
					});
					return result;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (error instanceof CustomerDuplicateScopeError)
				throw new ConflictException(error.message);
			if (error instanceof CustomerCapacityExceededError)
				throw new ConflictException(error.message);
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("客户或请求已变化，请刷新后重试");
			throw error;
		}
	}
	async list(userId: string, companyId: string) {
		await new AccessService(this.db).assert(userId, "company", "read");
		const company = await this.db.company.findFirst({
			where: {
				id: companyId,
				poolState: "PRIVATE",
				recycleEntry: { is: null },
				AND: [await new AccessService(this.db).scope(userId, "company")],
			},
			select: {
				id: true,
				followingVersion: true,
				poolState: true,
				owner: { select: { id: true, name: true } },
				followingMembers: customerFollowingMembersSelect,
			},
		});
		if (!company) throw new ForbiddenException("没有该客户的读取权限");
		return {
			companyId: company.id,
			version: company.followingVersion,
			members: customerFollowers({
				poolState: company.poolState,
				recycled: false,
				owner: company.owner,
				followingMembers: company.followingMembers,
			}),
		};
	}

	async exit(
		userId: string,
		raw: z.input<typeof customerFollowingExitInput>,
		mode: "SELF" | "REMOVE" = "SELF",
	) {
		const input = customerFollowingExitInput.parse(raw);
		const targetUserId = input.targetUserId ?? userId;
		if (
			(mode === "SELF" && targetUserId !== userId) ||
			(mode === "REMOVE" && targetUserId === userId)
		)
			throw new ForbiddenException("取消自身跟进与移除他人必须分别操作");
		const action = mode === "SELF" ? "cancel_following" : "remove_follower";
		const requestHash = createHash("sha256")
			.update(JSON.stringify({ ...input, targetUserId, mode }))
			.digest("hex");
		const auditId = `following-${createHash("sha256").update(`${userId}:${input.requestId}`).digest("hex")}`;
		try {
			return await this.db.$transaction(
				async (tx) => {
					const access = new AccessService(tx as Db);
					await access.assert(userId, "company", action);
					await readCustomerDuplicateScope(tx);
					const receipt = await tx.accessAudit.findUnique({
						where: { id: auditId },
					});
					if (receipt) {
						const stored = z
							.object({ requestHash: z.string(), result: exitResult })
							.parse(receipt.after);
						if (
							receipt.actorId !== userId ||
							stored.requestHash !== requestHash
						)
							throw new ConflictException("同一请求编号已用于其他操作");
						return stored.result;
					}
					await access.assert(userId, "company", "read");
					if (
						!(await customerTaskIsActive(
							tx,
							{ companyId: input.companyId },
							true,
						))
					)
						throw new ForbiddenException("客户不存在或不可操作");
					const company = await tx.company.findFirst({
						where: {
							id: input.companyId,
							poolState: "PRIVATE",
							AND: [
								await access.scope(userId, "company", "read"),
								await access.scope(userId, "company", action, true),
							],
						},
						select: {
							id: true,
							ownerId: true,
							followingVersion: true,
							poolVersion: true,
							followingMembers: {
								select: { userId: true },
								orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
							},
						},
					});
					if (!company)
						throw new ForbiddenException("没有该客户的跟进操作权限");
					if (company.followingVersion !== input.version)
						throw new ConflictException("跟进人已变化，请刷新后重试");
					const members = company.followingMembers.map(
						(member) => member.userId,
					);
					if (company.ownerId && !members.includes(company.ownerId))
						members.unshift(company.ownerId);
					if (!members.includes(targetUserId))
						throw new ConflictException("该成员已不再跟进此客户");
					const remaining = members.filter((id) => id !== targetUserId);
					const ownerId =
						company.ownerId && remaining.includes(company.ownerId)
							? company.ownerId
							: (remaining[0] ?? null);
					const settings = remaining.length
						? null
						: await tx.customerPoolSettings.findUnique({
								where: { id: WORKSPACE_ID },
							});
					if (!remaining.length && !settings)
						throw new ConflictException("请先完成公海配置");
					const updated = await tx.company.updateMany({
						where: {
							id: company.id,
							poolState: "PRIVATE",
							followingVersion: input.version,
							poolVersion: company.poolVersion,
						},
						data: {
							ownerId,
							followingVersion: { increment: 1 },
							...(!remaining.length
								? {
										poolState: "PUBLIC" as const,
										poolPreviousOwnerId: company.ownerId,
										poolEnteredAt: new Date(),
										poolEntryMethod: "MANUAL" as const,
										poolVersion: { increment: 1 },
									}
								: {}),
						},
					});
					if (updated.count !== 1)
						throw new ConflictException("客户已变化，请刷新后重试");
					await tx.customerFollower.deleteMany({
						where: { companyId: company.id, userId: targetUserId },
					});
					await tx.customerFollower.createMany({
						data: remaining.map((id) => ({
							companyId: company.id,
							userId: id,
						})),
						skipDuplicates: true,
					});
					await assertStoredCustomerPoolOwnership(tx, company.id);
					if (!remaining.length)
						await tx.customerPoolEvent.create({
							data: {
								companyId: company.id,
								kind: "RELEASE",
								actorId: userId,
								requestId: input.requestId,
								requestHash,
								previousOwnerId: company.ownerId,
								settingsVersion: settings!.version,
								poolVersion: company.poolVersion + 1,
							},
						});
					const result = exitResult.parse({
						companyId: company.id,
						followingVersion: input.version + 1,
						poolState: remaining.length ? "PRIVATE" : "PUBLIC",
						ownerId,
						remaining: remaining.length,
					});
					const stoppedAgentTasks = await tx.$executeRaw`
						UPDATE "agentTask" SET "finishedAt"=now(), outcome='Cancelled: customer following access withdrawn.'
						WHERE "finishedAt" IS NULL AND (${!remaining.length} OR "userId"=${targetUserId})
						AND ("companyId"=${company.id}
						OR "contactId" IN (SELECT id FROM contact WHERE "companyId"=${company.id})
						OR "dealId" IN (SELECT id FROM deal WHERE "companyId"=${company.id})
						OR "emailThreadId" IN (SELECT t.id FROM "emailThread" t LEFT JOIN contact c ON c.id=t."contactId" LEFT JOIN deal d ON d.id=t."dealId" WHERE t."companyId"=${company.id} OR c."companyId"=${company.id} OR d."companyId"=${company.id}))
					`;
					const stoppedFollowTasks = await tx.$executeRaw`
						UPDATE "customerFollowTask" SET status='CANCELED', version=version+1, "updatedAt"=now()
						WHERE "companyId"=${company.id} AND status='PENDING' AND (${!remaining.length} OR "executorId"=${targetUserId})
					`;
					const stoppedReplyTasks = await tx.$executeRaw`
						UPDATE "customerMailReplyTask" SET status='CANCELED', version=version+1, "updatedAt"=now()
						WHERE "companyId"=${company.id} AND status='PENDING' AND (${!remaining.length} OR "executorId"=${targetUserId})
					`;
					await tx.accessAudit.create({
						data: {
							id: auditId,
							actorId: userId,
							action: `customer.following.${mode === "SELF" ? "cancel" : "remove"}`,
							targetId: company.id,
							before: {
								members,
								ownerId: company.ownerId,
								followingVersion: input.version,
							},
							after: {
								requestHash,
								result,
								stoppedAgentTasks,
								stoppedFollowTasks,
								stoppedReplyTasks,
							},
						},
					});
					return result;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (error instanceof CustomerDuplicateScopeError)
				throw new ConflictException(error.message);
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("客户或请求已变化，请刷新后重试");
			throw error;
		}
	}
}
