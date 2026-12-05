import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceAdmin, requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	requireCustomerAssignmentAccess,
	requireCustomerBulkAssignmentAccess,
} from "./customer-assignment-access";
import { appendCustomerHistory } from "./customer-history";
import type {
	customerTagAssignInput,
	customerTagDeleteInput,
	customerTagListInput,
	customerTagSaveInput,
} from "./customer-tags.contracts";
import { customerTagBulkInput } from "./customer-tags.contracts";
import { customerTagOwner, customerTagReadScope } from "./customer-tags.logic";

const select = {
	id: true,
	name: true,
	color: true,
	scope: true,
	ownerId: true,
	version: true,
} as const;

@Injectable()
export class CustomerTagsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async authorized<T>(
		userId: string,
		procedure: string,
		scope: "COMPANY" | "PRIVATE" | null,
		mutation: boolean,
		operation: () => Promise<T>,
	) {
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			`customerSettings.${procedure}`,
			mutation,
		);
		if (mutation && scope === "COMPANY") {
			if (
				context &&
				!grantScopes(context.grants, "settings", "manage_customer").includes(
					"all",
				)
			)
				throw new ForbiddenException("没有管理公司标签的权限");
			if (!context) await requireWorkspaceAdmin(this.db, userId);
		}
		return context ? withAccess(context, operation) : operation();
	}

	list(userId: string, input: z.infer<typeof customerTagListInput>) {
		return this.authorized(userId, "tags", input.scope, false, async () => {
			const where = {
				scope: input.scope,
				ownerId: customerTagOwner(input.scope, userId),
				...(input.q
					? { name: { contains: input.q, mode: "insensitive" as const } }
					: {}),
			};
			const [rows, total] = await Promise.all([
				this.db.customerTag.findMany({
					where,
					select,
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
					orderBy: [{ name: "asc" }, { id: "asc" }],
				}),
				this.db.customerTag.count({ where }),
			]);
			return { rows, total };
		});
	}

	options(userId: string) {
		return this.authorized(userId, "tagOptions", null, false, () =>
			this.db.customerTag.findMany({
				where: customerTagReadScope(userId),
				select,
				orderBy: [{ scope: "asc" }, { name: "asc" }, { id: "asc" }],
			}),
		);
	}

	async assign(userId: string, input: z.infer<typeof customerTagAssignInput>) {
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			"companies.update",
			true,
		);
		const operation = () =>
			this.transaction(async (tx) => {
				await requireCustomerAssignmentAccess(
					tx as Db,
					userId,
					input.companyId,
				);
				const visible = customerTagReadScope(userId);
				const current = await tx.customerTagAssignment.findMany({
					where: { companyId: input.companyId, tag: { is: visible } },
					select: { tagId: true },
				});
				if (
					JSON.stringify(current.map((row) => row.tagId).sort()) !==
					JSON.stringify([...new Set(input.expectedTagIds)].sort())
				)
					throw new ConflictException("客户标签已更新，请刷新后重试");
				const ids = [...new Set(input.tagIds)];
				if (
					(await tx.customerTag.count({
						where: { AND: [{ id: { in: ids } }, visible] },
					})) !== ids.length
				)
					throw new NotFoundException("所选标签不存在或没有访问权限");
				const before = await this.companyTagSnapshot(tx, [input.companyId]);
				await tx.customerTagAssignment.deleteMany({
					where: {
						companyId: input.companyId,
						tag: { is: visible },
						tagId: { notIn: ids },
					},
				});
				const retained = new Set(current.map((row) => row.tagId));
				const added = ids.filter((id) => !retained.has(id));
				if (added.length)
					await tx.customerTagAssignment.createMany({
						data: added.map((tagId) => ({
							companyId: input.companyId,
							tagId,
							createdById: userId,
						})),
					});
				await this.recordTagChanges(tx, userId, [input.companyId], before);
				return { companyId: input.companyId, tagIds: ids };
			});
		return context ? withAccess(context, operation) : operation();
	}

	async applyBulk(userId: string, input: z.infer<typeof customerTagBulkInput>) {
		input = customerTagBulkInput.parse(input);
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			"companies.update",
			true,
		);
		const operation = () =>
			this.transaction(async (tx) => {
				await requireCustomerBulkAssignmentAccess(
					tx as Db,
					userId,
					input.companyIds,
				);
				const visible = customerTagReadScope(userId);
				if (
					(await tx.customerTag.count({
						where: { AND: [{ id: { in: input.tagIds } }, visible] },
					})) !== input.tagIds.length
				)
					throw new NotFoundException("所选标签不存在或没有访问权限");
				const before = await this.companyTagSnapshot(tx, input.companyIds);
				const result =
					input.mode === "add"
						? await tx.customerTagAssignment.createMany({
								data: input.companyIds.flatMap((companyId) =>
									input.tagIds.map((tagId) => ({
										companyId,
										tagId,
										createdById: userId,
									})),
								),
								skipDuplicates: true,
							})
						: await tx.customerTagAssignment.deleteMany({
								where: {
									companyId: { in: input.companyIds },
									tagId: { in: input.tagIds },
									tag: { is: visible },
								},
							});
				await this.recordTagChanges(tx, userId, input.companyIds, before);
				return {
					companyIds: input.companyIds,
					mode: input.mode,
					changedAssignments: result.count,
				};
			});
		return context ? withAccess(context, operation) : operation();
	}

	save(userId: string, input: z.infer<typeof customerTagSaveInput>) {
		return this.authorized(
			userId,
			input.scope === "COMPANY" ? "saveCompanyTag" : "savePrivateTag",
			input.scope,
			true,
			() =>
				this.transaction(async (tx) => {
					const ownerId = customerTagOwner(input.scope, userId);
					if (input.id) {
						const row = await tx.customerTag.findFirst({
							where: { id: input.id, scope: input.scope, ownerId },
							select: { version: true },
						});
						if (!row) throw new NotFoundException("标签不存在或没有访问权限");
						if (row.version !== input.version)
							throw new ConflictException("标签已更新，请刷新后重试");
					} else if (input.version !== 0)
						throw new BadRequestException("新标签版本必须为零");
					const duplicate = await tx.customerTag.findFirst({
						where: {
							scope: input.scope,
							ownerId,
							name: { equals: input.name, mode: "insensitive" },
							...(input.id ? { id: { not: input.id } } : {}),
						},
						select: { id: true },
					});
					if (duplicate) throw new ConflictException("当前范围已存在同名标签");
					const data = { name: input.name, color: input.color };
					return input.id
						? tx.customerTag.update({
								where: {
									id: input.id,
									version: input.version,
									scope: input.scope,
									ownerId,
								},
								data: { ...data, version: { increment: 1 } },
								select,
							})
						: tx.customerTag.create({
								data: {
									...data,
									scope: input.scope,
									ownerId,
									createdById: userId,
								},
								select,
							});
				}),
		);
	}

	delete(
		userId: string,
		scope: "COMPANY" | "PRIVATE",
		input: z.infer<typeof customerTagDeleteInput>,
	) {
		return this.authorized(
			userId,
			scope === "COMPANY" ? "deleteCompanyTag" : "deletePrivateTag",
			scope,
			true,
			() =>
				this.transaction(async (tx) => {
					const ownerId = customerTagOwner(scope, userId);
					const row = await tx.customerTag.findFirst({
						where: { id: input.id, scope, ownerId },
						select: { version: true },
					});
					if (!row) throw new NotFoundException("标签不存在或没有访问权限");
					if (row.version !== input.version)
						throw new ConflictException("标签已更新，请刷新后重试");
					const usage = await tx.$queryRaw<{ occupied: boolean }[]>(
						Prisma.sql`SELECT EXISTS (SELECT 1 FROM "customerTagAssignment" WHERE "tagId" = ${input.id}) AS "occupied"`,
					);
					if (usage[0]?.occupied)
						throw new ConflictException("请先移除客户标签关联");
					await tx.customerTag.delete({
						where: { id: input.id, version: input.version, scope, ownerId },
					});
					return { deleted: true };
				}),
		);
	}

	private async companyTagSnapshot(
		tx: Prisma.TransactionClient,
		companyIds: string[],
	) {
		const rows = await tx.customerTagAssignment.findMany({
			where: {
				companyId: { in: companyIds },
				tag: { is: { scope: "COMPANY", ownerId: null } },
			},
			select: { companyId: true, tag: { select: { name: true } } },
			orderBy: [{ companyId: "asc" }, { tagId: "asc" }],
		});
		return new Map(
			companyIds.map((id) => [
				id,
				rows.filter((row) => row.companyId === id).map((row) => row.tag.name),
			]),
		);
	}

	private async recordTagChanges(
		tx: Prisma.TransactionClient,
		actorId: string,
		companyIds: string[],
		before: Map<string, string[]>,
	) {
		const after = await this.companyTagSnapshot(tx, companyIds);
		for (const companyId of companyIds) {
			const previous = before.get(companyId) ?? [];
			const next = after.get(companyId) ?? [];
			if (JSON.stringify(previous) === JSON.stringify(next)) continue;
			await appendCustomerHistory(tx, {
				companyId,
				actorId,
				kind: "COMPANY_EDIT",
				changes: [{ field: "companyTags", before: previous, after: next }],
			});
		}
	}

	private async transaction<T>(
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	): Promise<T> {
		try {
			return await this.db.$transaction(operation, {
				isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
			});
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2034", "P2025", "P2003"].includes(error.code)
			)
				throw new ConflictException("标签已更新，请刷新后重试");
			throw error;
		}
	}
}
