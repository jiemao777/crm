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
import type { fundAccountSaveInput } from "./fund-accounts.contracts";
import { fundAccountFields, maskBankNumber } from "./order-fund-account";

const pageSize = 20;
const orderBy = [
	{ name: "asc" },
	{ id: "asc" },
] satisfies Prisma.FundAccountOrderByWithRelationInput[];

@Injectable()
export class FundAccountsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, page: number) {
		const role = await requireWorkspaceRole(this.db, userId);
		const [items, total] = await Promise.all([
			this.db.fundAccount.findMany({
				...paginate({ page, pageSize }),
				orderBy,
				select: { ...fundAccountFields, id: true, version: true, active: true },
			}),
			this.db.fundAccount.count(),
		]);
		return {
			rows: items.map(({ number, ...row }) => ({
				...row,
				number: maskBankNumber(number),
			})),
			total,
			pageSize,
			canManage: role === "owner" || role === "admin",
		};
	}

	async options(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		return this.db.fundAccount.findMany({
			where: { active: true },
			orderBy,
			select: { id: true, name: true, version: true },
		});
	}

	async save(userId: string, input: z.infer<typeof fundAccountSaveInput>) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					await requireWorkspaceAdmin(tx, userId);
					const { id, version, number, ...fields } = input;
					const normalizedName = fields.name
						.normalize("NFKC")
						.toLocaleLowerCase("en-US");
					if (normalizedName.length > 200)
						throw new BadRequestException("资金账户名称过长");
					const data = {
						...fields,
						normalizedName,
						address: fields.address || null,
						moreInformation: fields.moreInformation || null,
					};
					const before = id
						? await tx.fundAccount.findUnique({
								where: { id },
								select: { name: true, active: true, version: true },
							})
						: null;
					if (id && before?.version !== version)
						throw new ConflictException("资金账户已变更，请刷新后重试");
					if (!id && !number) throw new BadRequestException("请填写银行账号");
					const select = {
						id: true,
						name: true,
						active: true,
						version: true,
					} as const;
					const saved = id
						? await tx.fundAccount.update({
								where: { id, version },
								data: {
									...data,
									...(number ? { number } : {}),
									version: { increment: 1 },
								},
								select,
							})
						: await tx.fundAccount.create({
								data: { ...data, number: number ?? "" },
								select,
							});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							targetId: saved.id,
							action: before ? "fundAccount.update" : "fundAccount.create",
							before: before ?? Prisma.DbNull,
							after: {
								name: saved.name,
								active: saved.active,
								version: saved.version,
								numberChanged: !!number,
							},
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
					"资金账户名称已存在或记录已变更，请刷新后重试",
				);
			throw error;
		}
	}
}
