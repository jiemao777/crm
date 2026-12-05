import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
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
import { customerSourceTargetWhere } from "./customer-source-value";
import {
	CUSTOMER_SOURCE_MAX_POSITION,
	type customerSourceDeleteInput,
	type customerSourceListInput,
	type customerSourceOptionsInput,
	type customerSourceOrderInput,
	type customerSourceSaveInput,
} from "./customer-sources.contracts";
import { okkiCustomerSourceOptions } from "./okki-customer-source-options";

const select = {
	id: true,
	name: true,
	targets: true,
	enabled: true,
	position: true,
	version: true,
} as const;

const sourceOrder = [
	{ position: "asc" },
	{ name: "asc" },
	{ id: "asc" },
] satisfies Prisma.CustomerSourceOrderByWithRelationInput[];

type SourcePosition = { id: string; version: number; position: number };

@Injectable()
export class CustomerSourcesService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async authorized<T>(
		userId: string,
		path: string,
		mutation: boolean,
		operation: () => Promise<T>,
	) {
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(userId, path, mutation);
		if (mutation) {
			if (
				context &&
				!grantScopes(context.grants, "settings", "manage_customer").includes(
					"all",
				)
			)
				throw new ForbiddenException("没有管理客户来源的权限");
			if (!context) await requireWorkspaceAdmin(this.db, userId);
		}
		return context ? withAccess(context, operation) : operation();
	}

	list(userId: string, input: z.infer<typeof customerSourceListInput>) {
		return this.authorized(
			userId,
			"customerSettings.sources",
			false,
			async () => {
				const where = {
					parentId: null,
					...(input.q && {
						name: { contains: input.q, mode: "insensitive" as const },
					}),
				};
				const [rows, total] = await Promise.all([
					this.db.customerSource.findMany({
						where,
						select,
						orderBy: sourceOrder,
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
					}),
					this.db.customerSource.count({ where }),
				]);
				return { rows, total };
			},
		);
	}

	tree(userId: string) {
		return this.authorized(userId, "customerSettings.sourceTree", false, () =>
			this.db.customerSource.findMany({
				select: { ...select, parentId: true },
				orderBy: sourceOrder,
			}),
		);
	}

	addOkkiSources(userId: string) {
		return this.authorized(
			userId,
			"customerSettings.addOkkiSources",
			true,
			() =>
				this.transaction(async (tx) => {
					const existing = await tx.customerSource.findMany({
						select: { ...select, normalizedName: true, parentId: true },
					});
					const byName = new Map(
						existing.map((row) => [row.normalizedName, row]),
					);
					let rootPosition =
						Math.max(
							-1,
							...existing
								.filter((row) => !row.parentId)
								.map((row) => row.position),
						) + 1;
					const added = [];
					for (const { name, children = [] } of okkiCustomerSourceOptions) {
						let root = byName.get(name.toLowerCase());
						if (!root) {
							root = await tx.customerSource.create({
								data: {
									name,
									normalizedName: name.toLowerCase(),
									targets: ["LEAD", "CUSTOMER", "DEAL"],
									position: rootPosition++,
									createdById: userId,
								},
								select: { ...select, normalizedName: true, parentId: true },
							});
							added.push(root);
						}
						if (root.parentId) continue;
						let position =
							Math.max(
								-1,
								...existing
									.filter((row) => row.parentId === root.id)
									.map((row) => row.position),
							) + 1;
						for (const child of children) {
							const normalizedName = child.toLowerCase();
							if (byName.has(normalizedName)) continue;
							added.push(
								await tx.customerSource.create({
									data: {
										name: child,
										normalizedName,
										parentId: root.id,
										targets: root.targets,
										position: position++,
										createdById: userId,
									},
									select: { ...select, normalizedName: true, parentId: true },
								}),
							);
						}
					}
					if (added.length)
						await tx.accessAudit.create({
							data: {
								actorId: userId,
								action: "customer_sources.add_okki",
								targetId: "customer-sources",
								after: added.map(({ id, name, parentId }) => ({
									id,
									name,
									parentId,
								})),
							},
						});
					return { added: added.length };
				}),
		);
	}

	reorder(userId: string, input: z.infer<typeof customerSourceOrderInput>) {
		return this.authorized(
			userId,
			"customerSettings.reorderSources",
			true,
			() =>
				this.transaction(async (tx) => {
					const siblings = await tx.customerSource.findMany({
						where: { parentId: input.parentId },
						select: { id: true, position: true, version: true },
					});
					const byId = new Map(siblings.map((row) => [row.id, row]));
					if (
						siblings.length !== input.rows.length ||
						input.rows.some((row) => byId.get(row.id)?.version !== row.version)
					)
						throw new ConflictException("来源列表已变更，请重新加载后排序");
					const moved = input.rows
						.map((row, position) => ({ ...row, position }))
						.filter((row) => byId.get(row.id)?.position !== row.position);
					await this.updateSiblingPositions(tx, input.parentId, moved);
					return { updated: true };
				}),
		);
	}

	options(userId: string, input: z.infer<typeof customerSourceOptionsInput>) {
		return this.authorized(userId, "companies.list", false, async () => {
			const [roots, configured] = await Promise.all([
				this.db.customerSource.findMany({
					where: {
						parentId: null,
						enabled: true,
						targets: { has: input.target },
					},
					select: {
						...select,
						parentId: true,
						children: {
							where: { enabled: true, targets: { has: input.target } },
							select: { ...select, parentId: true },
							orderBy: sourceOrder,
						},
					},
					orderBy: sourceOrder,
				}),
				this.db.customerSource.count({
					where: customerSourceTargetWhere(input.target),
				}),
			]);
			return {
				rows: roots.flatMap(({ children, ...root }) => [root, ...children]),
				configured: configured > 0,
			};
		});
	}

	save(userId: string, input: z.infer<typeof customerSourceSaveInput>) {
		return this.authorized(userId, "customerSettings.saveSource", true, () =>
			this.transaction(async (tx) => {
				let parentId = input.parent?.id ?? null;
				let previousPosition: number | undefined;
				if (input.parent) {
					if (input.id) throw new BadRequestException("不能移动来源所属层级");
					const parent = await tx.customerSource.findUnique({
						where: { id: input.parent.id },
						select: { parentId: true, version: true, targets: true },
					});
					if (!parent || parent.version !== input.parent.version)
						throw new ConflictException("一级来源已变更，请重新加载");
					if (parent.parentId) throw new BadRequestException("仅支持两级来源");
					if (input.targets.some((target) => !parent.targets.includes(target)))
						throw new BadRequestException("子级来源的适用范围必须属于一级来源");
				}
				if (input.id) {
					const existing = await tx.customerSource.findUnique({
						where: { id: input.id },
						select: {
							id: true,
							name: true,
							version: true,
							parentId: true,
							position: true,
							targets: true,
							parent: { select: { targets: true } },
						},
					});
					if (!existing) throw new NotFoundException("客户来源不存在");
					if (existing.version !== input.version)
						throw new ConflictException("来源已更新，请重新加载");
					parentId = existing.parentId;
					previousPosition = existing.position;
					if (existing.parent) {
						const allowed = existing.parent.targets;
						if (input.targets.some((target) => !allowed.includes(target)))
							throw new BadRequestException(
								"子级来源的适用范围必须属于一级来源",
							);
					} else {
						const removed = existing.targets.filter(
							(target) => !input.targets.includes(target),
						);
						if (
							removed.length &&
							(await tx.customerSource.count({
								where: { parentId: existing.id, targets: { hasSome: removed } },
							}))
						)
							throw new ConflictException(
								"子级来源仍使用该适用范围，请先调整子级来源",
							);
					}
					if (
						existing.name !== input.name &&
						(await this.inUse(tx, existing.name))
					)
						throw new ConflictException(
							"来源已被客户使用，请保留名称或停用来源",
						);
				} else if (input.version !== 0)
					throw new BadRequestException("新来源版本必须为零");
				const position =
					previousPosition === input.position
						? previousPosition
						: await this.makeRoomForSource(
								tx,
								parentId,
								input,
								previousPosition,
							);
				const data = {
					name: input.name,
					normalizedName: input.name.toLowerCase(),
					targets: input.targets,
					enabled: input.enabled,
					position,
				};
				return input.id
					? tx.customerSource.update({
							where: { id: input.id, version: input.version },
							data: { ...data, version: { increment: 1 } },
							select,
						})
					: tx.customerSource.create({
							data: {
								...data,
								createdById: userId,
								parentId,
							},
							select,
						});
			}),
		);
	}

	private async makeRoomForSource(
		tx: Prisma.TransactionClient,
		parentId: string | null,
		{
			id,
			position: requestedPosition,
		}: Pick<z.infer<typeof customerSourceSaveInput>, "id" | "position">,
		previousPosition: number | undefined,
	) {
		const siblings = await tx.customerSource.findMany({
			where: { parentId, ...(id && { id: { not: id } }) },
			select: { id: true, position: true, version: true },
			orderBy: sourceOrder,
		});
		if (siblings.length > CUSTOMER_SOURCE_MAX_POSITION)
			throw new BadRequestException("同一级来源已达到排序上限");

		const movingLater =
			previousPosition !== undefined && requestedPosition > previousPosition;
		const followingIndex = siblings.findIndex((sibling) =>
			movingLater
				? sibling.position > requestedPosition
				: sibling.position >= requestedPosition,
		);
		const index = followingIndex === -1 ? siblings.length : followingIndex;
		const following = siblings.slice(index);
		const position = Math.min(
			Math.max(index, requestedPosition),
			CUSTOMER_SOURCE_MAX_POSITION - following.length,
		);
		const moved: SourcePosition[] = [];
		let slot = position;
		for (const [offset, sibling] of siblings
			.slice(0, index)
			.reverse()
			.entries()) {
			slot = Math.max(index - offset - 1, Math.min(sibling.position, slot - 1));
			if (slot !== sibling.position) moved.push({ ...sibling, position: slot });
		}
		slot = position;
		for (const [offset, sibling] of following.entries()) {
			const lastAvailable =
				CUSTOMER_SOURCE_MAX_POSITION - (following.length - offset - 1);
			slot = Math.min(lastAvailable, Math.max(sibling.position, slot + 1));
			if (slot !== sibling.position) moved.push({ ...sibling, position: slot });
		}
		await this.updateSiblingPositions(tx, parentId, moved);
		return position;
	}

	private async updateSiblingPositions(
		tx: Prisma.TransactionClient,
		parentId: string | null,
		moved: SourcePosition[],
	) {
		if (!moved.length) return;
		const updated = await tx.$executeRaw`
			UPDATE "customerSource" s
			SET "position" = move.position, "version" = s.version + 1, "updatedAt" = CURRENT_TIMESTAMP
			FROM jsonb_to_recordset(${JSON.stringify(moved)}::jsonb) AS move(id text, version int, position int)
			WHERE s.id = move.id AND s.version = move.version
			AND s."parentId" IS NOT DISTINCT FROM ${parentId}::text
		`;
		if (updated !== moved.length)
			throw new ConflictException("来源列表已变更，请重新加载后排序");
	}

	delete(userId: string, input: z.infer<typeof customerSourceDeleteInput>) {
		return this.authorized(userId, "customerSettings.deleteSource", true, () =>
			this.transaction(async (tx) => {
				const existing = await tx.customerSource.findUnique({
					where: { id: input.id },
					select: { name: true, version: true },
				});
				if (!existing) throw new NotFoundException("客户来源不存在");
				if (existing.version !== input.version)
					throw new ConflictException("来源已更新，请重新加载");
				if (await this.inUse(tx, existing.name))
					throw new ConflictException("来源已被客户使用，请停用来源");
				if (await tx.customerSource.count({ where: { parentId: input.id } }))
					throw new ConflictException("请先处理该来源下的子级来源");
				await tx.customerSource.delete({
					where: { id: input.id, version: input.version },
				});
				return { deleted: true };
			}),
		);
	}

	private async inUse(tx: Prisma.TransactionClient, name: string) {
		const rows = await tx.$queryRaw<{ used: boolean }[]>(
			Prisma.sql`SELECT EXISTS (
				SELECT 1 FROM "company"
				WHERE lower(trim("leadSource")) = lower(trim(${name})) OR ARRAY[${name}]::text[] <@ "additionalLeadSources"
				UNION ALL
				SELECT 1 FROM "deal" WHERE lower(trim("leadSource")) = lower(trim(${name}))
			) AS used`,
		);
		return rows[0]?.used === true;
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
				isTransactionWriteConflict(error) ||
				(error instanceof Prisma.PrismaClientKnownRequestError &&
					["P2002", "P2025"].includes(error.code))
			)
				throw new ConflictException("来源名称已存在或配置已变更，请重新加载");
			throw error;
		}
	}
}
