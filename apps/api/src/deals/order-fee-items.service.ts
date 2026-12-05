import { isWorkspaceAdmin } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceAdmin, requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { paginate } from "../trpc/list-input";
import type { orderFeeItemSaveInput } from "./order-fees.contracts";

const pageSize = 20;
const orderBy = [
	{ name: "asc" },
	{ id: "asc" },
] satisfies Prisma.OrderFeeItemOrderByWithRelationInput[];
const option = { id: true, name: true, version: true } as const;
const item = { ...option, description: true, active: true } as const;

@Injectable()
export class OrderFeeItemsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, page: number) {
		const role = await requireWorkspaceRole(this.db, userId);
		const [rows, total] = await Promise.all([
			this.db.orderFeeItem.findMany({
				...paginate({ page, pageSize }),
				orderBy,
				select: item,
			}),
			this.db.orderFeeItem.count(),
		]);
		return { rows, total, pageSize, canManage: isWorkspaceAdmin(role) };
	}

	async options(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		return this.db.orderFeeItem.findMany({
			where: { active: true },
			orderBy,
			select: option,
		});
	}

	async save(userId: string, input: z.infer<typeof orderFeeItemSaveInput>) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					await requireWorkspaceAdmin(tx, userId);
					const { id, version, name, description, active } = input;
					const normalizedName = name
						.normalize("NFKC")
						.toLocaleLowerCase("en-US");
					if (normalizedName.length > 200)
						throw new BadRequestException("费用项目名称过长");
					const data = {
						name,
						description: description || null,
						active,
						normalizedName,
					};
					const before = id
						? await tx.orderFeeItem.findUnique({ where: { id }, select: item })
						: null;
					if (id && before?.version !== version)
						throw new ConflictException("费用项目已变更，请刷新后重试");
					const saved = id
						? await tx.orderFeeItem.update({
								where: { id, version },
								data: { ...data, version: { increment: 1 } },
								select: item,
							})
						: await tx.orderFeeItem.create({ data, select: item });
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							targetId: saved.id,
							action: before ? "orderFeeItem.update" : "orderFeeItem.create",
							before: before ?? Prisma.DbNull,
							after: saved,
						},
					});
					return saved;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				isTransactionWriteConflict(error) ||
				(error instanceof Prisma.PrismaClientKnownRequestError &&
					["P2002", "P2025"].includes(error.code))
			)
				throw new ConflictException(
					"费用项目名称已存在或记录已变更，请刷新后重试",
				);
			throw error;
		}
	}
}
