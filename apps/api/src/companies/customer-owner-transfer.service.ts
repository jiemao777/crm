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
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceRole, resolveOwnerId } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { appendCustomerHistory } from "./customer-history";
import {
	customerOwnerPrepareInput,
	customerOwnerTransferInput,
} from "./customer-owner-transfer.contracts";

const transferResult = z
	.object({
		requestId: z.uuid(),
		companyIds: z.array(z.string()),
		targetUserId: z.string(),
		updated: z.number().int().nonnegative(),
	})
	.strict();

@Injectable()
export class CustomerOwnerTransferService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async prepare(
		userId: string,
		raw: z.input<typeof customerOwnerPrepareInput>,
	) {
		const input = customerOwnerPrepareInput.parse(raw);
		const action = input.mode === "REASSIGN" ? "reassign" : "assign";
		return this.db.$transaction(
			async (tx) => {
				const role = await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				const permission = await access.assert(userId, "company", action);
				if (!permission.enabled && role !== "owner" && role !== "admin")
					throw new ForbiddenException("需要配置客户分配权限");
				await access.assert(userId, "company", "read");
				for (const companyId of [...input.companyIds].sort()) {
					if (!(await customerTaskIsActive(tx, { companyId })))
						throw new ConflictException(
							"客户已进入回收箱，请恢复后再变更负责人",
						);
				}
				const rows = await tx.company.findMany({
					where: {
						id: { in: input.companyIds },
						poolState: "PRIVATE",
						AND: [
							await access.scope(userId, "company", "read"),
							await access.scope(userId, "company", action),
						],
					},
					orderBy: { id: "asc" },
					select: { id: true, ownerId: true, updatedAt: true },
				});
				if (rows.length !== input.companyIds.length)
					throw new ForbiddenException("所选客户不存在或没有读取／分配权限");
				return rows.map((row) => ({
					...row,
					updatedAt: row.updatedAt.toISOString(),
				}));
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async apply(
		userId: string,
		raw: z.input<typeof customerOwnerTransferInput>,
		hooks?: {
			begin: (tx: Prisma.TransactionClient) => Promise<void>;
			finish: (tx: Prisma.TransactionClient) => Promise<void>;
		},
	) {
		const input = customerOwnerTransferInput.parse(raw);
		const action = input.mode === "REASSIGN" ? "reassign" : "assign";
		const path =
			input.mode === "REASSIGN"
				? "companies.reassignOwner"
				: "companies.transferOwner";
		const access = new AccessService(this.db);
		const context = await access.requestContext(userId, path, true);
		const companies = [...input.companies]
			.sort((a, b) => a.id.localeCompare(b.id))
			.map((company) => ({
				...company,
				updatedAt: new Date(company.updatedAt).toISOString(),
			}));
		const inputHash = createHash("sha256")
			.update(JSON.stringify({ ...input, companies }))
			.digest("hex");
		const operation = () =>
			this.db.$transaction(
				async (tx) => {
					if (hooks) await hooks.begin(tx);
					await readCustomerDuplicateScope(tx);
					const role = await requireWorkspaceRole(tx as Db, userId);
					const fresh = new AccessService(tx as Db);
					const permission = await fresh.assert(userId, "company", action);
					if (!permission.enabled && role !== "owner" && role !== "admin")
						throw new ForbiddenException("需要配置客户分配权限");
					for (const company of companies) {
						if (
							!(await customerTaskIsActive(tx, { companyId: company.id }, true))
						)
							throw new ConflictException(
								"客户已进入回收箱，请恢复后再变更负责人",
							);
					}
					const receipt = await tx.customerOwnerTransferReceipt.findUnique({
						where: {
							actorId_requestId: {
								actorId: userId,
								requestId: input.requestId,
							},
						},
					});
					if (receipt) {
						if (hooks)
							throw new ConflictException(
								"该请求已有归属变更收据，请刷新后核对",
							);
						if (receipt.inputHash !== inputHash)
							throw new ConflictException("请求标识已用于不同的归属变更");
						return transferResult.parse(receipt.result);
					}
					await requireWorkspaceRole(tx as Db, input.targetUserId);
					await fresh.assert(userId, "company", "read");
					const ids = companies.map((company) => company.id);
					const rows = await tx.company.findMany({
						where: {
							id: { in: ids },
							poolState: "PRIVATE",
							AND: [
								await fresh.scope(userId, "company", "read"),
								await fresh.scope(userId, "company", action),
							],
						},
						select: {
							id: true,
							ownerId: true,
							updatedAt: true,
							owner: { select: { name: true } },
							followingMembers: { select: { userId: true } },
						},
					});
					if (rows.length !== companies.length)
						throw new ForbiddenException("所选客户不存在或没有读取／分配权限");
					const snapshots = new Map(
						companies.map((company) => [company.id, company]),
					);
					for (const row of rows) {
						const before = snapshots.get(row.id);
						if (
							!before ||
							row.ownerId !== before.ownerId ||
							row.updatedAt.toISOString() !== before.updatedAt
						)
							throw new ConflictException("客户已变更，请刷新后重新选择");
						await resolveOwnerId(
							tx as Db,
							userId,
							input.targetUserId,
							"company",
							row.id,
							action,
						);
					}
					const sharing = Object.entries(input.sharing)
						.filter(([, enabled]) => enabled)
						.map(([kind]) =>
							kind === "orders"
								? ("ORDERS" as const)
								: kind === "mail"
									? ("MAIL" as const)
									: ("CALENDAR" as const),
						);
					if (sharing.length) {
						await fresh.assert(userId, "company", "share");
						if (
							(await tx.company.count({
								where: {
									id: { in: ids },
									AND: [await fresh.scope(userId, "company", "share")],
								},
							})) !== ids.length
						)
							throw new ForbiddenException("没有共享所选客户资源的权限");
					}
					if (input.sharing.mail) {
						const [total] = await tx.$queryRaw<{ count: bigint }[]>(Prisma.sql`
						SELECT COUNT(*)::bigint AS count FROM "emailMessage" m
						JOIN "emailThread" t ON t.id = m."threadId"
						WHERE t."companyId" IN (${Prisma.join(ids)})
					`);
						const readable = await tx.emailMessage.count({
							where: {
								thread: { companyId: { in: ids } },
								AND: [readableMailMessages(userId)],
							},
						});
						if (!total || total.count !== BigInt(readable))
							throw new ForbiddenException("没有共享所选客户全部邮件的权限");
					}
					if (input.sharing.orders || input.sharing.calendar) {
						const sourceContext = await fresh.requestContext(
							userId,
							path,
							true,
						);
						if (input.sharing.orders) {
							const [total] = await tx.$queryRaw<
								{ count: bigint }[]
							>(Prisma.sql`
							SELECT COUNT(*)::bigint AS count FROM "salesOrder" s
							WHERE s."companyId" IN (${Prisma.join(ids)}) AND s."legacySource" IS NULL
							`);
							const readable = await tx.salesOrder.count({
								where: {
									companyId: { in: ids },
									legacySource: null,
									AND: [
										(sourceContext?.scopes.SalesOrder ??
											{}) as Prisma.SalesOrderWhereInput,
									],
								},
							});
							if (!total || total.count !== BigInt(readable))
								throw new ForbiddenException("没有共享所选客户全部订单的权限");
						}
						if (input.sharing.calendar) {
							const [total] = await tx.$queryRaw<
								{ count: bigint }[]
							>(Prisma.sql`
							SELECT COUNT(*)::bigint AS count FROM "calendarEvent"
							WHERE "companyId" IN (${Prisma.join(ids)})
							`);
							const readable = await tx.calendarEvent.count({
								where: {
									companyId: { in: ids },
									AND: [
										(sourceContext?.scopes.CalendarEvent ??
											{}) as Prisma.CalendarEventWhereInput,
									],
								},
							});
							if (!total || total.count !== BigInt(readable))
								throw new ForbiddenException("没有共享所选客户全部日程的权限");
						}
					}
					const changed = rows.filter(
						(row) =>
							row.ownerId !== input.targetUserId ||
							(input.mode === "REASSIGN" &&
								(row.followingMembers.length !== 1 ||
									row.followingMembers[0]?.userId !== input.targetUserId)),
					);
					await assertCustomerCapacityAvailable(
						tx,
						input.targetUserId,
						changed.filter(
							(row) =>
								row.ownerId !== input.targetUserId &&
								!row.followingMembers.some(
									(member) => member.userId === input.targetUserId,
								),
						).length,
					);
					const target = await tx.user.findUniqueOrThrow({
						where: { id: input.targetUserId },
						select: { name: true },
					});
					for (const row of changed) {
						const updated = await tx.company.updateMany({
							where: {
								id: row.id,
								ownerId: row.ownerId,
								updatedAt: row.updatedAt,
								poolState: "PRIVATE",
							},
							data: {
								ownerId: input.targetUserId,
								followingVersion: { increment: 1 },
							},
						});
						if (updated.count !== 1)
							throw new ConflictException("客户已变更，请刷新后重新选择");
						await tx.customerFollower.deleteMany({
							where: {
								companyId: row.id,
								...(input.mode === "REASSIGN"
									? {}
									: { userId: row.ownerId ?? "" }),
							},
						});
						await tx.customerFollower.upsert({
							where: {
								companyId_userId: {
									companyId: row.id,
									userId: input.targetUserId,
								},
							},
							create: {
								companyId: row.id,
								userId: input.targetUserId,
								grantedById: userId,
							},
							update: {},
						});
						await assertStoredCustomerPoolOwnership(tx, row.id);
						await appendCustomerHistory(tx, {
							companyId: row.id,
							actorId: userId,
							kind: "COMPANY_EDIT",
							changes: [
								{
									field: "owner",
									before: row.owner?.name ?? null,
									after: target.name,
								},
							],
						});
					}
					for (const companyId of ids)
						for (const kind of sharing)
							await tx.customerResourceShare.upsert({
								where: {
									companyId_recipientId_kind: {
										companyId,
										recipientId: input.targetUserId,
										kind,
									},
								},
								create: {
									companyId,
									recipientId: input.targetUserId,
									kind,
									grantedById: userId,
								},
								update: { grantedById: userId, version: { increment: 1 } },
							});
					const result = {
						requestId: input.requestId,
						companyIds: ids,
						targetUserId: input.targetUserId,
						updated: changed.length,
					};
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer.owner.transfer",
							targetId: input.requestId,
							after: { ...result, mode: input.mode, sharing: input.sharing },
						},
					});
					await tx.customerOwnerTransferReceipt.create({
						data: {
							actorId: userId,
							requestId: input.requestId,
							inputHash,
							result,
						},
					});
					if (hooks) await hooks.finish(tx);
					return result;
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					timeout: hooks ? 60000 : 5000,
				},
			);
		try {
			return await (context ? withAccess(context, operation) : operation());
		} catch (error) {
			if (
				hooks &&
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2034"
			)
				throw error;
			if (error instanceof CustomerDuplicateScopeError)
				throw new ConflictException(error.message);
			if (error instanceof CustomerCapacityExceededError)
				throw new ConflictException(error.message);
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException(
					"客户归属状态已变化，请使用原请求重试或刷新",
				);
			throw error;
		}
	}
}
