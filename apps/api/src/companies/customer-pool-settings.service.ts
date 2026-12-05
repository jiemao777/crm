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
import { customerCriteriaWhere } from "./customer-criteria-query";
import {
	customerPoolClaimLimitSaveInput,
	customerPoolConfigListInput,
	customerPoolReasonSaveInput,
	customerPoolSettingsSaveInput,
	customerPoolVersionedId,
	customerPoolWhitelistInput,
} from "./customer-pool.contracts";
import {
	customerPoolRuleSaveInput,
	customerPoolRuleTarget,
	customerPoolRuleToggleInput,
} from "./customer-pool-rules.contracts";
import { customerSegmentFilters } from "./customer-segments.contracts";

@Injectable()
export class CustomerPoolSettingsService {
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
			if (manage) throw new ForbiddenException("没有管理公海配置的权限");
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
			throw new ForbiddenException("没有访问公海配置配置的权限");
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
				["P2002", "P2003", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("公海配置已被使用或配置已变更，请重新加载");
			throw error;
		}
	}

	private async audit(
		tx: Prisma.TransactionClient,
		actorId: string,
		action: string,
		targetId: string,
		before: object | null,
		after: object | null,
	) {
		await tx.accessAudit.create({
			data: {
				actorId,
				action,
				targetId,
				before: before
					? (JSON.parse(JSON.stringify(before)) as Prisma.InputJsonObject)
					: undefined,
				after: after
					? (JSON.parse(JSON.stringify(after)) as Prisma.InputJsonObject)
					: undefined,
			},
		});
	}

	private async members(tx: Prisma.TransactionClient, userIds: string[]) {
		const users = await tx.user.findMany({
			where: {
				id: { in: userIds },
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			select: { id: true },
		});
		if (users.length !== userIds.length)
			throw new ForbiddenException("成员已停用或不属于当前企业，请重新选择");
	}

	memberOptions(
		userId: string,
		raw: z.infer<typeof customerPoolConfigListInput>,
	) {
		const input = customerPoolConfigListInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.poolMembers",
			false,
			async (tx) => {
				const where: Prisma.UserWhereInput = {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
					...(input.q
						? { name: { contains: input.q, mode: "insensitive" } }
						: {}),
				};
				const [rows, total] = await Promise.all([
					tx.user.findMany({
						where,
						select: { id: true, name: true },
						orderBy: [{ name: "asc" }, { id: "asc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
					}),
					tx.user.count({ where }),
				]);
				return { rows, total };
			},
		);
	}

	private async ruleTarget(
		tx: Prisma.TransactionClient,
		userId: string,
		raw: z.infer<typeof customerPoolRuleTarget>,
	) {
		const target = customerPoolRuleTarget.parse(raw);
		if (target.kind === "SEGMENT") {
			const segment = await tx.customerSegment.findFirst({
				where: { id: target.segmentId, userId },
				select: { filters: true },
			});
			if (!segment)
				throw new NotFoundException("规则生效范围不存在或无权使用，请重新选择");
			const filters = customerSegmentFilters.parse(segment.filters);
			if (filters.criteria) customerCriteriaWhere(filters.criteria, { userId });
			return target;
		}
		const exists =
			target.kind === "GROUP"
				? target.groupId === null ||
					(await tx.customerGroup.findUnique({
						where: { id: target.groupId },
						select: { id: true },
					}))
				: target.kind === "STAGE"
					? target.stageId === null ||
						(await tx.customerStage.findUnique({
							where: { id: target.stageId },
							select: { id: true },
						}))
					: false;
		if (!exists)
			throw new NotFoundException("规则生效范围不存在或无权使用，请重新选择");
		return target;
	}

	rules(userId: string, raw: z.infer<typeof customerPoolConfigListInput>) {
		const input = customerPoolConfigListInput.parse(raw);
		return this.run(userId, "customerSettings.poolRules", false, async (tx) => {
			const where: Prisma.CustomerPoolRuleWhereInput = input.q
				? { name: { contains: input.q, mode: "insensitive" } }
				: {};
			const [rows, total] = await Promise.all([
				tx.customerPoolRule.findMany({
					where,
					orderBy: [{ createdAt: "asc" }, { id: "asc" }],
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
				}),
				tx.customerPoolRule.count({ where }),
			]);
			const parsed = rows.map((row) => ({
				...row,
				target: customerPoolRuleTarget.parse(row.target),
			}));
			const groupIds = parsed.flatMap((row) =>
				row.target.kind === "GROUP" && row.target.groupId !== null
					? [row.target.groupId]
					: [],
			);
			const stageIds = parsed.flatMap((row) =>
				row.target.kind === "STAGE" && row.target.stageId !== null
					? [row.target.stageId]
					: [],
			);
			const segmentIds = parsed.flatMap((row) =>
				row.target.kind === "SEGMENT" ? [row.target.segmentId] : [],
			);
			const [groups, stages, segments] = await Promise.all([
				tx.customerGroup.findMany({
					where: { id: { in: groupIds } },
					select: { id: true, name: true },
				}),
				tx.customerStage.findMany({
					where: { id: { in: stageIds } },
					select: { id: true, name: true },
				}),
				tx.customerSegment.findMany({
					where: { id: { in: segmentIds }, userId },
					select: { id: true, name: true },
				}),
			]);
			return {
				rows: parsed.map((row) => {
					const target = row.target;
					const targetName =
						target.kind === "GROUP"
							? groups.find((entry) => entry.id === target.groupId)?.name
							: target.kind === "STAGE"
								? stages.find((entry) => entry.id === target.stageId)?.name
								: segments.find((entry) => entry.id === target.segmentId)?.name;
					return { ...row, targetName: targetName ?? null };
				}),
				total,
			};
		});
	}

	saveRule(userId: string, raw: z.infer<typeof customerPoolRuleSaveInput>) {
		const input = customerPoolRuleSaveInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.savePoolRule",
			true,
			async (tx) => {
				const existing =
					input.mode === "update"
						? await tx.customerPoolRule.findUnique({ where: { id: input.id } })
						: null;
				if (input.mode === "update" && !existing)
					throw new NotFoundException("移入公海规则不存在");
				if (input.mode === "update" && existing?.version !== input.version)
					throw new ConflictException("移入公海规则已变更，请重新加载");
				const target = await this.ruleTarget(tx, userId, input.target);
				const data = {
					name: input.name,
					configuredById: userId,
					enabled: input.enabled,
					target,
					condition: input.condition.kind,
					days: input.condition.days,
					startsAt: new Date(input.startsAt),
				};
				const result =
					input.mode === "create"
						? await tx.customerPoolRule.create({
								data: { ...data, createdById: userId },
							})
						: await tx.customerPoolRule.update({
								where: { id: input.id, version: input.version },
								data: { ...data, version: { increment: 1 } },
							});
				await this.audit(
					tx,
					userId,
					`customer.pool.rule.${input.mode}`,
					result.id,
					existing,
					result,
				);
				return {
					...result,
					target: customerPoolRuleTarget.parse(result.target),
				};
			},
		);
	}

	toggleRule(userId: string, raw: z.infer<typeof customerPoolRuleToggleInput>) {
		const input = customerPoolRuleToggleInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.togglePoolRule",
			true,
			async (tx) => {
				const existing = await tx.customerPoolRule.findUnique({
					where: { id: input.id },
				});
				if (!existing) throw new NotFoundException("移入公海规则不存在");
				if (existing.version !== input.version)
					throw new ConflictException("移入公海规则已变更，请重新加载");
				if (input.enabled)
					await this.ruleTarget(
						tx,
						userId,
						customerPoolRuleTarget.parse(existing.target),
					);
				const result = await tx.customerPoolRule.update({
					where: { id: input.id, version: input.version },
					data: {
						enabled: input.enabled,
						configuredById: userId,
						version: { increment: 1 },
					},
				});
				await this.audit(
					tx,
					userId,
					"customer.pool.rule.toggle",
					result.id,
					existing,
					result,
				);
				return {
					id: result.id,
					version: result.version,
					enabled: result.enabled,
				};
			},
		);
	}

	deleteRule(userId: string, raw: z.infer<typeof customerPoolVersionedId>) {
		const input = customerPoolVersionedId.parse(raw);
		return this.run(
			userId,
			"customerSettings.deletePoolRule",
			true,
			async (tx) => {
				const existing = await tx.customerPoolRule.findUnique({
					where: { id: input.id },
				});
				if (!existing) throw new NotFoundException("移入公海规则不存在");
				if (existing.version !== input.version)
					throw new ConflictException("移入公海规则已变更，请重新加载");
				await tx.customerPoolRule.delete({
					where: { id: input.id, version: input.version },
				});
				await this.audit(
					tx,
					userId,
					"customer.pool.rule.delete",
					input.id,
					existing,
					null,
				);
				return { deleted: true };
			},
		);
	}

	settings(userId: string) {
		return this.run(userId, "customerSettings.poolSettings", false, (tx) =>
			tx.customerPoolSettings.findUnique({ where: { id: WORKSPACE_ID } }),
		);
	}

	saveSettings(
		userId: string,
		raw: z.infer<typeof customerPoolSettingsSaveInput>,
	) {
		const { version, ...data } = customerPoolSettingsSaveInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.savePoolSettings",
			true,
			async (tx) => {
				const existing = await tx.customerPoolSettings.findUnique({
					where: { id: WORKSPACE_ID },
				});
				if (existing ? existing.version !== version : version !== null)
					throw new ConflictException("公海配置已变更，请重新加载");
				const result = existing
					? await tx.customerPoolSettings.update({
							where: { id: WORKSPACE_ID, version: existing.version },
							data: { ...data, version: { increment: 1 } },
						})
					: await tx.customerPoolSettings.create({
							data: { id: WORKSPACE_ID, ...data },
						});
				await this.audit(
					tx,
					userId,
					"customer.pool.settings",
					WORKSPACE_ID,
					existing,
					result,
				);
				return result;
			},
		);
	}

	reasons(userId: string, raw: z.infer<typeof customerPoolConfigListInput>) {
		const input = customerPoolConfigListInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.poolReasons",
			false,
			async (tx) => {
				const where: Prisma.CustomerPoolReasonWhereInput = input.q
					? { name: { contains: input.q, mode: "insensitive" } }
					: {};
				const [rows, total] = await Promise.all([
					tx.customerPoolReason.findMany({
						where,
						orderBy: [{ position: "asc" }, { id: "asc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
					}),
					tx.customerPoolReason.count({ where }),
				]);
				return { rows, total };
			},
		);
	}

	saveReason(userId: string, raw: z.infer<typeof customerPoolReasonSaveInput>) {
		const input = customerPoolReasonSaveInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.savePoolReason",
			true,
			async (tx) => {
				if (input.mode === "create") {
					const last = await tx.customerPoolReason.findFirst({
						orderBy: [{ position: "desc" }, { id: "desc" }],
						select: { position: true },
					});
					const result = await tx.customerPoolReason.create({
						data: { name: input.name, position: (last?.position ?? -1) + 1 },
					});
					await this.audit(
						tx,
						userId,
						"customer.pool.reason.create",
						result.id,
						null,
						result,
					);
					return result;
				}
				const existing = await tx.customerPoolReason.findUnique({
					where: { id: input.id },
				});
				if (!existing) throw new NotFoundException("移入公海原因不存在");
				if (existing.version !== input.version)
					throw new ConflictException("移入公海原因已变更，请重新加载");
				const result = await tx.customerPoolReason.update({
					where: { id: input.id, version: input.version },
					data: { name: input.name, version: { increment: 1 } },
				});
				await this.audit(
					tx,
					userId,
					"customer.pool.reason.update",
					result.id,
					existing,
					result,
				);
				return result;
			},
		);
	}

	deleteReason(userId: string, raw: z.infer<typeof customerPoolVersionedId>) {
		const input = customerPoolVersionedId.parse(raw);
		return this.run(
			userId,
			"customerSettings.deletePoolReason",
			true,
			async (tx) => {
				const existing = await tx.customerPoolReason.findUnique({
					where: { id: input.id },
				});
				if (!existing) throw new NotFoundException("移入公海原因不存在");
				if (existing.version !== input.version)
					throw new ConflictException("移入公海原因已变更，请重新加载");
				await tx.customerPoolReason.delete({
					where: { id: input.id, version: input.version },
				});
				await this.audit(
					tx,
					userId,
					"customer.pool.reason.delete",
					input.id,
					existing,
					null,
				);
				return { deleted: true };
			},
		);
	}

	claimLimits(
		userId: string,
		raw: z.infer<typeof customerPoolConfigListInput>,
	) {
		const input = customerPoolConfigListInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.poolClaimLimits",
			false,
			async (tx) => {
				const where: Prisma.CustomerPoolClaimLimitWhereInput = input.q
					? { user: { name: { contains: input.q, mode: "insensitive" } } }
					: {};
				const [rows, total] = await Promise.all([
					tx.customerPoolClaimLimit.findMany({
						where,
						include: {
							user: { select: { id: true, name: true, disabledAt: true } },
						},
						orderBy: { id: "asc" },
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
					}),
					tx.customerPoolClaimLimit.count({ where }),
				]);
				return { rows, total };
			},
		);
	}

	saveClaimLimit(
		userId: string,
		raw: z.infer<typeof customerPoolClaimLimitSaveInput>,
	) {
		const input = customerPoolClaimLimitSaveInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.savePoolClaimLimit",
			true,
			async (tx) => {
				if (input.mode === "create") {
					await this.members(tx, input.userIds);
					if (
						await tx.customerPoolClaimLimit.count({
							where: { userId: { in: input.userIds } },
						})
					)
						throw new ConflictException("所选成员已有领取上限，请编辑现有规则");
					const rows = [];
					for (const target of input.userIds) {
						const result = await tx.customerPoolClaimLimit.create({
							data: {
								userId: target,
								quantity: input.quantity,
								period: input.period,
							},
						});
						await this.audit(
							tx,
							userId,
							"customer.pool.limit.create",
							result.id,
							null,
							result,
						);
						rows.push(result);
					}
					return { rows };
				}
				const existing = await tx.customerPoolClaimLimit.findUnique({
					where: { id: input.id },
				});
				if (!existing) throw new NotFoundException("领取上限不存在");
				if (existing.version !== input.version)
					throw new ConflictException("领取上限已变更，请重新加载");
				await this.members(tx, [existing.userId]);
				const result = await tx.customerPoolClaimLimit.update({
					where: { id: input.id, version: input.version },
					data: {
						quantity: input.quantity,
						period: input.period,
						version: { increment: 1 },
					},
				});
				await this.audit(
					tx,
					userId,
					"customer.pool.limit.update",
					result.id,
					existing,
					result,
				);
				return { rows: [result] };
			},
		);
	}

	deleteClaimLimit(
		userId: string,
		raw: z.infer<typeof customerPoolVersionedId>,
	) {
		const input = customerPoolVersionedId.parse(raw);
		return this.run(
			userId,
			"customerSettings.deletePoolClaimLimit",
			true,
			async (tx) => {
				const existing = await tx.customerPoolClaimLimit.findUnique({
					where: { id: input.id },
				});
				if (!existing) throw new NotFoundException("领取上限不存在");
				if (existing.version !== input.version)
					throw new ConflictException("领取上限已变更，请重新加载");
				await tx.customerPoolClaimLimit.delete({
					where: { id: input.id, version: input.version },
				});
				await this.audit(
					tx,
					userId,
					"customer.pool.limit.delete",
					input.id,
					existing,
					null,
				);
				return { deleted: true };
			},
		);
	}

	whitelist(userId: string, raw: z.infer<typeof customerPoolConfigListInput>) {
		const input = customerPoolConfigListInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.poolWhitelist",
			false,
			async (tx) => {
				const settings = await tx.customerPoolSettings.findUnique({
					where: { id: WORKSPACE_ID },
					select: { hideDisabledWhitelistMembers: true },
				});
				const where: Prisma.CustomerPoolWhitelistWhereInput = {
					user: {
						...(settings?.hideDisabledWhitelistMembers
							? { disabledAt: null }
							: {}),
						...(input.q
							? { name: { contains: input.q, mode: "insensitive" } }
							: {}),
					},
				};
				const [rows, total] = await Promise.all([
					tx.customerPoolWhitelist.findMany({
						where,
						include: {
							user: { select: { id: true, name: true, disabledAt: true } },
						},
						orderBy: { userId: "asc" },
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
					}),
					tx.customerPoolWhitelist.count({ where }),
				]);
				return { rows, total };
			},
		);
	}

	changeWhitelist(
		userId: string,
		raw: z.infer<typeof customerPoolWhitelistInput>,
	) {
		const input = customerPoolWhitelistInput.parse(raw);
		return this.run(
			userId,
			"customerSettings.changePoolWhitelist",
			true,
			async (tx) => {
				if (input.mode === "add") await this.members(tx, input.userIds);
				const result =
					input.mode === "add"
						? await tx.customerPoolWhitelist.createMany({
								data: input.userIds.map((userId) => ({ userId })),
								skipDuplicates: true,
							})
						: await tx.customerPoolWhitelist.deleteMany({
								where: { userId: { in: input.userIds } },
							});
				await this.audit(
					tx,
					userId,
					`customer.pool.whitelist.${input.mode}`,
					WORKSPACE_ID,
					null,
					{ userIds: input.userIds, changed: result.count },
				);
				return { changed: result.count };
			},
		);
	}
}
