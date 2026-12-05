import { type Db, Prisma } from "@crm/db";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { ConflictException, Injectable } from "@nestjs/common";
import type { z } from "zod";
import { InjectDatabase } from "../database/database.constants";
import type {
	deleteOrderStatusInput,
	saveOrderStatusInput,
	setOrderTransitionInput,
} from "./sales-order-settings.contracts";
import {
	canManageSalesOrderSettings,
	requireSalesOrderSettingsAccess,
} from "./sales-order-settings-access";

const statusSelect = {
	id: true,
	name: true,
	phase: true,
	sortOrder: true,
	version: true,
} as const;

@Injectable()
export class SalesOrderSettingsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async get(userId: string) {
		const canManage = await canManageSalesOrderSettings(this.db, userId);
		const [statuses, blocked] = await Promise.all([
			this.db.salesOrderStatusOption.findMany({
				orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
				select: statusSelect,
			}),
			this.db.salesOrderBlockedTransition.findMany({
				select: { fromId: true, toId: true },
			}),
		]);
		return {
			statuses,
			blocked,
			canManage,
		};
	}

	save(userId: string, input: z.infer<typeof saveOrderStatusInput>) {
		return this.write(userId, async (tx) => {
			const { id, version, ...data } = input;
			const before = id ? await this.currentStatus(tx, id, version) : null;
			const after = before
				? await tx.salesOrderStatusOption.update({
						where: { id: before.id, version },
						data: { ...data, version: { increment: 1 } },
						select: statusSelect,
					})
				: await tx.salesOrderStatusOption.create({
						data,
						select: statusSelect,
					});
			if (before && before.phase !== after.phase) {
				const where = {
					statusOptionId: after.id,
					legacySource: null,
					status: { not: after.phase },
				};
				if (
					!["DRAFT", "CANCELLED"].includes(after.phase) &&
					(await tx.salesOrder.count({
						where: {
							...where,
							OR: [
								{ approvalState: null, status: { in: ["DRAFT", "CANCELLED"] } },
								{ approvalState: { in: ["DRAFT", "SUBMITTED", "REJECTED"] } },
							],
						},
					}))
				)
					throw new ConflictException(
						"仍有待审核订单使用此状态，不能直接改变所属流程",
					);
				await tx.salesOrder.updateMany({
					where,
					data: { status: after.phase },
				});
			}
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: before
						? "salesOrderStatus.update"
						: "salesOrderStatus.create",
					targetId: after.id,
					before: before ?? Prisma.DbNull,
					after,
				},
			});
			return after;
		});
	}

	remove(userId: string, input: z.infer<typeof deleteOrderStatusInput>) {
		return this.write(userId, async (tx) => {
			const before = await this.currentStatus(tx, input.id, input.version);
			await tx.salesOrderStatusOption.delete({
				where: { id: input.id, version: input.version },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "salesOrderStatus.delete",
					targetId: input.id,
					before,
				},
			});
			return { id: input.id };
		});
	}

	setTransition(
		userId: string,
		input: z.infer<typeof setOrderTransitionInput>,
	) {
		return this.write(userId, async (tx) => {
			const { fromId, toId, allowed, expectedAllowed } = input;
			const pair = { fromId, toId };
			const where = { fromId_toId: pair };
			const [statusCount, existing] = await Promise.all([
				tx.salesOrderStatusOption.count({
					where: { id: { in: [fromId, toId] } },
				}),
				tx.salesOrderBlockedTransition.findUnique({ where }),
			]);
			if (statusCount !== 2)
				throw new ConflictException("订单状态已变更，请刷新后重试");
			if (expectedAllowed !== !existing)
				throw new ConflictException("这项流转规则已变更，请刷新后重试");
			if (allowed === expectedAllowed) return { ...pair, allowed };
			if (allowed) await tx.salesOrderBlockedTransition.delete({ where });
			else await tx.salesOrderBlockedTransition.create({ data: pair });
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "salesOrderStatus.transition",
					targetId: fromId,
					before: { ...pair, allowed: expectedAllowed },
					after: { ...pair, allowed },
				},
			});
			return { ...pair, allowed };
		});
	}

	private async currentStatus(
		tx: Prisma.TransactionClient,
		id: string,
		version: number,
	) {
		const status = await tx.salesOrderStatusOption.findUnique({
			where: { id },
			select: statusSelect,
		});
		if (!status || status.version !== version)
			throw new ConflictException("订单状态已变更，请刷新后重试");
		return status;
	}

	private async write<T>(
		userId: string,
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					await requireSalesOrderSettingsAccess(tx, userId);
					return operation(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (isTransactionWriteConflict(error))
				throw new ConflictException("订单设置已变更，请刷新后重试");
			if (error instanceof Prisma.PrismaClientKnownRequestError) {
				if (error.code === "P2002")
					throw new ConflictException("名称已存在或配置已变更，请刷新后重试");
				if (error.code === "P2025" || error.code === "P2003")
					throw new ConflictException("订单状态已变更，请刷新后重试");
			}
			throw error;
		}
	}
}
