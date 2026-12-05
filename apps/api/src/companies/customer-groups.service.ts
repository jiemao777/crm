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
	requireCustomerPoolGroupAccess,
} from "./customer-assignment-access";
import { assertCustomerGroupDepth } from "./customer-group-depth";
import type {
	customerGroupAssignInput,
	customerGroupDeleteInput,
	customerGroupSaveInput,
} from "./customer-groups.contracts";
import { customerGroupMoveInput } from "./customer-groups.contracts";
import { appendCustomerHistory } from "./customer-history";

@Injectable()
export class CustomerGroupsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async authorized<T>(
		userId: string,
		procedure: string,
		mutation: boolean,
		operation: () => Promise<T>,
	) {
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			`customerSettings.${procedure}`,
			mutation,
		);
		if (mutation) {
			if (
				context &&
				!grantScopes(context.grants, "settings", "manage_customer").includes(
					"all",
				)
			)
				throw new ForbiddenException("没有管理客户分组的权限");
			if (!context) await requireWorkspaceAdmin(this.db, userId);
		}
		return context ? withAccess(context, operation) : operation();
	}

	list(userId: string, options = false) {
		return this.authorized(
			userId,
			options ? "groupOptions" : "groups",
			false,
			() =>
				this.db.customerGroup.findMany({
					orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
					select: {
						id: true,
						name: true,
						parentId: true,
						position: true,
						version: true,
					},
				}),
		);
	}

	poolOptions(userId: string) {
		return this.transaction(async (tx) => {
			await requireCustomerPoolGroupAccess(tx as Db, userId);
			return tx.customerGroup.findMany({
				orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
				select: {
					id: true,
					name: true,
					parentId: true,
					position: true,
					version: true,
				},
			});
		});
	}

	async move(
		userId: string,
		raw: z.infer<typeof customerGroupMoveInput>,
		publicPool = false,
	) {
		const input = customerGroupMoveInput.parse(raw);
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			publicPool ? "customerPool.moveGroups" : "companies.update",
			true,
		);
		const poolState = publicPool ? ("PUBLIC" as const) : ("PRIVATE" as const);
		const operation = () =>
			this.transaction(async (tx) => {
				if (publicPool)
					await requireCustomerPoolGroupAccess(
						tx as Db,
						userId,
						input.companyIds,
					);
				else
					await requireCustomerBulkAssignmentAccess(
						tx as Db,
						userId,
						input.companyIds,
					);
				const companies = await tx.company.findMany({
					where: { id: { in: input.companyIds }, poolState },
					select: { id: true },
				});
				if (companies.length !== input.companyIds.length)
					throw new ConflictException("客户已更新，请刷新后重试");
				const current = await tx.customerGroupMembership.findMany({
					where: {
						companyId: { in: input.companyIds },
						company: { is: { poolState } },
					},
					select: { companyId: true, groupId: true },
				});
				const groupIds = [
					...new Set([
						...current.map((row) => row.groupId),
						...(input.groupId ? [input.groupId] : []),
					]),
				];
				const snapshots = groupIds.length
					? await tx.customerGroup.findMany({
							where: { id: { in: groupIds } },
							select: { id: true, name: true },
						})
					: [];
				const names = new Map(snapshots.map((group) => [group.id, group.name]));
				if (groupIds.some((id) => !names.has(id)))
					throw new NotFoundException("客户分组已变化，请重新加载");
				const target = input.groupId ? [input.groupId] : [];
				const changed = input.companyIds
					.map((companyId) => ({
						companyId,
						previous: current
							.filter((row) => row.companyId === companyId)
							.map((row) => row.groupId)
							.sort(),
					}))
					.filter(
						(entry) =>
							JSON.stringify(entry.previous) !== JSON.stringify(target),
					);
				if (changed.length) {
					await tx.customerGroupMembership.deleteMany({
						where: {
							companyId: { in: changed.map((entry) => entry.companyId) },
						},
					});
					const targetId = input.groupId;
					if (targetId)
						await tx.customerGroupMembership.createMany({
							data: changed.map((entry) => ({
								companyId: entry.companyId,
								groupId: targetId,
								createdById: userId,
							})),
						});
					for (const entry of changed)
						await appendCustomerHistory(tx, {
							companyId: entry.companyId,
							actorId: userId,
							kind: "COMPANY_EDIT",
							changes: [
								{
									field: "groups",
									before: entry.previous.map((id) => names.get(id) ?? ""),
									after: target.map((id) => names.get(id) ?? ""),
								},
							],
						});
				}
				return {
					companyIds: input.companyIds,
					groupId: input.groupId,
					changed: changed.length,
				};
			});
		return context ? withAccess(context, operation) : operation();
	}

	async assign(
		userId: string,
		input: z.infer<typeof customerGroupAssignInput>,
	) {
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
				const company = await tx.company.findUnique({
					where: { id: input.companyId },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在");
				const current = await tx.customerGroupMembership.findMany({
					where: { companyId: input.companyId },
					select: { groupId: true },
				});
				const expected = [...new Set(input.expectedGroupIds)].sort();
				if (
					JSON.stringify(current.map((row) => row.groupId).sort()) !==
					JSON.stringify(expected)
				)
					throw new ConflictException("客户分组已更新，请刷新后重试");
				const groupIds = [...new Set(input.groupIds)];
				if (
					(await tx.customerGroup.count({
						where: { id: { in: groupIds } },
					})) !== groupIds.length
				)
					throw new NotFoundException("所选分组不存在");
				const previousIds = current.map((row) => row.groupId).sort();
				if (
					JSON.stringify(previousIds) === JSON.stringify([...groupIds].sort())
				)
					return { companyId: input.companyId, groupIds };
				const snapshots = await tx.customerGroup.findMany({
					where: { id: { in: [...new Set([...previousIds, ...groupIds])] } },
					orderBy: { id: "asc" },
					select: { id: true, name: true },
				});
				const names = new Map(snapshots.map((group) => [group.id, group.name]));
				if ([...previousIds, ...groupIds].some((id) => !names.has(id)))
					throw new NotFoundException("客户分组已变化，请重新加载");
				await tx.customerGroupMembership.deleteMany({
					where: { companyId: input.companyId, groupId: { notIn: groupIds } },
				});
				const retained = new Set(current.map((row) => row.groupId));
				const added = groupIds.filter((id) => !retained.has(id));
				if (added.length)
					await tx.customerGroupMembership.createMany({
						data: added.map((groupId) => ({
							companyId: input.companyId,
							groupId,
							createdById: userId,
						})),
					});
				await appendCustomerHistory(tx, {
					companyId: input.companyId,
					actorId: userId,
					kind: "COMPANY_EDIT",
					changes: [
						{
							field: "groups",
							before: previousIds.map((id) => names.get(id) ?? ""),
							after: [...groupIds].sort().map((id) => names.get(id) ?? ""),
						},
					],
				});
				return { companyId: input.companyId, groupIds };
			});
		return context ? withAccess(context, operation) : operation();
	}

	save(userId: string, input: z.infer<typeof customerGroupSaveInput>) {
		return this.authorized(userId, "saveGroup", true, () =>
			this.transaction(async (tx) => {
				if (input.id) {
					const existing = await tx.customerGroup.findUnique({
						where: { id: input.id },
					});
					if (!existing) throw new NotFoundException("客户分组不存在");
					if (existing.version !== input.version)
						throw new ConflictException("分组已更新，请刷新后重试");
				} else if (input.version !== 0)
					throw new BadRequestException("新分组版本必须为零");
				const hierarchy = await tx.customerGroup.findMany({
					select: { id: true, parentId: true },
				});
				assertCustomerGroupDepth(hierarchy, input.id, input.parentId);
				const duplicate = await tx.customerGroup.findFirst({
					where: {
						parentId: input.parentId,
						name: { equals: input.name, mode: "insensitive" },
						...(input.id ? { id: { not: input.id } } : {}),
					},
					select: { id: true },
				});
				if (duplicate) throw new ConflictException("同一层级已存在同名分组");
				const data = {
					name: input.name,
					parentId: input.parentId,
					position: input.position,
				};
				return input.id
					? tx.customerGroup.update({
							where: { id: input.id, version: input.version },
							data: { ...data, version: { increment: 1 } },
						})
					: tx.customerGroup.create({ data: { ...data, createdById: userId } });
			}),
		);
	}

	delete(userId: string, input: z.infer<typeof customerGroupDeleteInput>) {
		return this.authorized(userId, "deleteGroup", true, () =>
			this.transaction(async (tx) => {
				const row = await tx.customerGroup.findUnique({
					where: { id: input.id },
					select: {
						version: true,
						_count: { select: { children: true, memberships: true } },
					},
				});
				if (!row) throw new NotFoundException("客户分组不存在");
				if (row.version !== input.version)
					throw new ConflictException("分组已更新，请刷新后重试");
				if (row._count.children || row._count.memberships)
					throw new ConflictException("请先移除子分组和客户关联");
				await tx.customerGroup.delete({
					where: { id: input.id, version: input.version },
				});
				return { deleted: true };
			}),
		);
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
				throw new ConflictException("分组已变更或仍有关联，请刷新后重试");
			throw error;
		}
	}
}
