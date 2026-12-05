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
	customerStageDeleteInput,
	customerStageListInput,
	customerStageSaveInput,
} from "./customer-stages.contracts";

const select = {
	id: true,
	name: true,
	color: true,
	position: true,
	version: true,
} as const;

@Injectable()
export class CustomerStagesService {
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
			if (manage) throw new ForbiddenException("没有管理客户阶段的权限");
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
			throw new ForbiddenException("没有访问客户阶段配置的权限");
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
				throw new ConflictException("客户阶段已被使用或配置已变更，请重新加载");
			throw error;
		}
	}

	list(userId: string, raw: z.infer<typeof customerStageListInput>) {
		const input = customerStageListInput.parse(raw);
		return this.run(userId, "customerSettings.stages", false, async (tx) => {
			const where = input.q
				? { name: { contains: input.q, mode: "insensitive" as const } }
				: {};
			const rows = await tx.customerStage.findMany({
				where,
				select,
				orderBy: [{ position: "asc" }, { id: "asc" }],
				skip: (input.page - 1) * input.pageSize,
				take: input.pageSize,
			});
			return { rows, total: await tx.customerStage.count({ where }) };
		});
	}

	options(userId: string) {
		return this.run(
			userId,
			"customerSettings.stageOptions",
			false,
			(tx) =>
				tx.customerStage.findMany({
					select: { id: true, name: true, color: true },
					orderBy: [{ position: "asc" }, { id: "asc" }],
				}),
			"company",
		);
	}

	save(userId: string, raw: z.infer<typeof customerStageSaveInput>) {
		const input = customerStageSaveInput.parse(raw);
		return this.run(userId, "customerSettings.saveStage", true, async (tx) => {
			const data = {
				name: input.name,
				color: input.color,
			};
			if (input.mode === "create") {
				const last = await tx.customerStage.findFirst({
					orderBy: [{ position: "desc" }, { id: "desc" }],
					select: { position: true },
				});
				return tx.customerStage.create({
					data: { ...data, position: (last?.position ?? -1) + 1 },
					select,
				});
			}
			const existing = await tx.customerStage.findUnique({
				where: { id: input.id },
				select: { version: true },
			});
			if (!existing) throw new NotFoundException("客户阶段不存在");
			if (existing.version !== input.version)
				throw new ConflictException("客户阶段已更新，请重新加载");
			return tx.customerStage.update({
				where: { id: input.id, version: input.version },
				data: { ...data, version: { increment: 1 } },
				select,
			});
		});
	}

	delete(userId: string, raw: z.infer<typeof customerStageDeleteInput>) {
		const input = customerStageDeleteInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.deleteStage",
			true,
			async (tx) => {
				const existing = await tx.customerStage.findUnique({
					where: { id: input.id },
					select: { version: true },
				});
				if (!existing) throw new NotFoundException("客户阶段不存在");
				if (existing.version !== input.version)
					throw new ConflictException("客户阶段已更新，请重新加载");
				if (await tx.company.count({ where: { customerStageId: input.id } }))
					throw new ConflictException("客户阶段已被使用");
				await tx.customerStage.delete({
					where: { id: input.id, version: input.version },
				});
				return { deleted: true };
			},
		);
	}
}
