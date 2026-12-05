import { type Db, Prisma } from "@crm/db";
import { grantScopes, parseGrants } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerBusinessTypeDeleteInput,
	customerBusinessTypeListInput,
	customerBusinessTypeSaveInput,
} from "./customer-business-types.contracts";
import { customerTaskBusinessTypeReferences } from "./customer-task-business-types";

const select = { id: true, name: true, position: true, version: true } as const;

@Injectable()
export class CustomerBusinessTypesService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async authorize(
		tx: Prisma.TransactionClient,
		userId: string,
		manage: boolean,
		resource: "settings" | "company" = "settings",
	) {
		const role = await requireWorkspaceRole(tx as Db, userId);
		if (role === "owner" || role === "admin") return;
		const policy = await tx.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
		});
		if (!policy?.enabled) {
			if (manage) throw new ForbiddenException("没有管理客户类型的权限");
			return;
		}
		const assignment = await tx.accessMember.findUnique({ where: { userId } });
		const roles = await tx.accessRole.findMany({
			where: { id: { in: assignment?.roleIds ?? [] } },
			select: { grants: true },
		});
		const scopes = grantScopes(
			roles.flatMap((entry) => parseGrants(entry.grants)),
			resource,
			manage ? "manage_customer" : "read",
		);
		if (resource === "settings" ? !scopes.includes("all") : !scopes.length)
			throw new ForbiddenException("没有访问客户类型配置的权限");
	}

	private async run<T>(
		userId: string,
		path: string,
		manage: boolean,
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
		resource: "settings" | "company" = "settings",
	) {
		await requireWorkspaceRole(this.db, userId);
		await this.access.requestContext(userId, path, manage);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.authorize(tx, userId, manage, resource);
					return operation(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2003", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("客户类型已被使用或配置已变更，请重新加载");
			throw error;
		}
	}

	list(userId: string, raw: z.infer<typeof customerBusinessTypeListInput>) {
		const input = customerBusinessTypeListInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.businessTypes",
			false,
			async (tx) => {
				const where = input.q
					? { name: { contains: input.q, mode: "insensitive" as const } }
					: {};
				const rows = await tx.customerBusinessType.findMany({
					where,
					select,
					orderBy: [{ position: "asc" }, { id: "asc" }],
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
				});
				return { rows, total: await tx.customerBusinessType.count({ where }) };
			},
		);
	}

	options(userId: string) {
		return this.run(
			userId,
			"customerSettings.businessTypeOptions",
			false,
			(tx) =>
				tx.customerBusinessType.findMany({
					select: { id: true, name: true },
					orderBy: [{ position: "asc" }, { id: "asc" }],
				}),
			"company",
		);
	}

	save(userId: string, raw: z.infer<typeof customerBusinessTypeSaveInput>) {
		const input = customerBusinessTypeSaveInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.saveBusinessType",
			true,
			async (tx) => {
				const data = { name: input.name, position: input.position };
				if (input.mode === "create")
					return tx.customerBusinessType.create({ data, select });
				const existing = await tx.customerBusinessType.findUnique({
					where: { id: input.id },
					select: { version: true },
				});
				if (!existing) throw new NotFoundException("客户类型不存在");
				if (existing.version !== input.version)
					throw new ConflictException("客户类型已更新，请重新加载");
				return tx.customerBusinessType.update({
					where: { id: input.id, version: input.version },
					data: { ...data, version: { increment: 1 } },
					select,
				});
			},
		);
	}

	delete(userId: string, raw: z.infer<typeof customerBusinessTypeDeleteInput>) {
		const input = customerBusinessTypeDeleteInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.deleteBusinessType",
			true,
			async (tx) => {
				const existing = await tx.customerBusinessType.findUnique({
					where: { id: input.id },
					select: { version: true },
				});
				if (!existing) throw new NotFoundException("客户类型不存在");
				if (existing.version !== input.version)
					throw new ConflictException("客户类型已更新，请重新加载");
				if (await tx.company.count({ where: { businessTypeId: input.id } }))
					throw new ConflictException("客户类型已被使用");
				const references = customerTaskBusinessTypeReferences(input.id);
				const [followRules, replyRules] = await Promise.all([
					tx.customerFollowTaskRule.count({ where: references }),
					tx.customerMailReplyTaskRule.count({ where: references }),
				]);
				if (followRules || replyRules)
					throw new ConflictException(
						"客户类型已被任务规则使用，请先修改或删除对应规则",
					);
				await tx.customerBusinessType.delete({
					where: { id: input.id, version: input.version },
				});
				return { deleted: true };
			},
		);
	}
}
