import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { parseCustomerIntakeBlacklistPattern } from "@crm/db/customer-intake-blacklist";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerIntakeBlacklistCreateInput,
	customerIntakeBlacklistDeleteInput,
	customerIntakeBlacklistListInput,
} from "./customer-intake-blacklist.contracts";

@Injectable()
export class CustomerIntakeBlacklistService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	private async run<T>(
		userId: string,
		manage: boolean,
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					const role = await requireWorkspaceRole(tx as Db, userId);
					if (role !== "owner" && role !== "admin") {
						const permission = await new AccessService(tx as Db).effective(
							userId,
						);
						if (
							!permission.enabled ||
							!grantScopes(
								permission.grants,
								"settings",
								manage ? "manage_customer" : "read",
							).includes("all")
						)
							throw new ForbiddenException("没有访问建档黑名单配置的权限");
					}
					return operation(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("建档黑名单已存在或已变更，请重新加载");
			throw error;
		}
	}
	list(userId: string, raw: z.input<typeof customerIntakeBlacklistListInput>) {
		const input = customerIntakeBlacklistListInput.parse(raw);
		return this.run(userId, false, async (tx) => {
			const where = input.q
				? { value: { contains: input.q, mode: "insensitive" as const } }
				: {};
			const [rows, total] = await Promise.all([
				tx.customerIntakeBlacklist.findMany({
					where,
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
					select: {
						id: true,
						kind: true,
						value: true,
						version: true,
						createdAt: true,
					},
				}),
				tx.customerIntakeBlacklist.count({ where }),
			]);
			return { rows, total };
		});
	}
	create(
		userId: string,
		raw: z.input<typeof customerIntakeBlacklistCreateInput>,
	) {
		const input = customerIntakeBlacklistCreateInput.parse(raw);
		let rule: ReturnType<typeof parseCustomerIntakeBlacklistPattern>;
		try {
			rule = parseCustomerIntakeBlacklistPattern(input.pattern);
		} catch {
			throw new BadRequestException("需要有效的邮箱或邮箱后缀");
		}
		return this.run(userId, true, async (tx) => {
			const row = await tx.customerIntakeBlacklist.create({
				data: { ...rule, createdById: userId },
				select: { id: true, kind: true, value: true, version: true },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_intake_blacklist.create",
					targetId: row.id,
					after: { kind: row.kind, value: row.value, version: row.version },
				},
			});
			return row;
		});
	}
	delete(
		userId: string,
		raw: z.input<typeof customerIntakeBlacklistDeleteInput>,
	) {
		const input = customerIntakeBlacklistDeleteInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const row = await tx.customerIntakeBlacklist.findFirst({ where: input });
			if (!row) throw new ConflictException("建档黑名单已变更，请重新加载");
			const removed = await tx.customerIntakeBlacklist.deleteMany({
				where: input,
			});
			if (removed.count !== 1)
				throw new ConflictException("建档黑名单已变更，请重新加载");
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_intake_blacklist.delete",
					targetId: row.id,
					before: { kind: row.kind, value: row.value, version: row.version },
				},
			});
			return { deleted: true };
		});
	}
}
