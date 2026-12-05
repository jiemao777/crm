import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { recordManualCustomerPoolSelection } from "@crm/db/customer-duplicate-check";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { z as schema } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	poolOrganizationConfigureInput,
	poolOrganizationDuplicateScopeInput,
	poolOrganizationGroupCreateInput,
	poolOrganizationGroupDeleteInput,
	poolOrganizationGroupSaveInput,
	poolOrganizationOwnershipRebuildInput,
	poolOrganizationOwnershipResolveInput,
	poolOrganizationOwnershipReviewsInput,
} from "./customer-pool-organizations.contracts";
import {
	checkPoolOwnership,
	type PoolOwnershipReason,
} from "./customer-pool-ownership-check";

@Injectable()
export class CustomerPoolOrganizationsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async run<T>(
		userId: string,
		manage: boolean,
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
		manageAction:
			| "manage_pool_groups"
			| "manage_duplicate" = "manage_pool_groups",
	) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					const role = await requireWorkspaceRole(tx as Db, userId);
					if (role !== "owner" && role !== "admin") {
						const access = await new AccessService(tx as Db).effective(userId);
						if (
							!access.enabled ||
							!grantScopes(
								access.grants,
								"settings",
								manage ? manageAction : "read",
							).includes("all")
						)
							throw new ForbiddenException("没有管理公海分组的权限");
					}
					if (manage)
						await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"customer-pool-organizations"}))`;
					return operation(tx);
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					timeout: 30_000,
				},
			);
		} catch (error) {
			if (
				isTransactionWriteConflict(error) ||
				(error instanceof Prisma.PrismaClientKnownRequestError &&
					["P2002", "P2003", "P2025"].includes(error.code))
			)
				throw new ConflictException("公海分组或成员归属已变化，请重新加载");
			throw error;
		}
	}

	private async settings(tx: Prisma.TransactionClient) {
		return (
			(await tx.customerPoolOrganizationSettings.findUnique({
				where: { id: WORKSPACE_ID },
			})) ?? {
				id: WORKSPACE_ID,
				enabled: false,
				defaultGroupId: null,
				activeDuplicateScope: "COMPANY" as const,
				requestedDuplicateScope: null,
				version: 0,
			}
		);
	}

	private async requireVersion(tx: Prisma.TransactionClient, version: number) {
		const settings = await this.settings(tx);
		if (settings.version !== version)
			throw new ConflictException("公海组织设置已变化，请重新加载");
		return settings;
	}

	private async advance(
		tx: Prisma.TransactionClient,
		userId: string,
		version: number,
	) {
		if (version === 0)
			return tx.customerPoolOrganizationSettings.create({
				data: { id: WORKSPACE_ID, updatedById: userId },
			});
		return tx.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID, version },
			data: { version: { increment: 1 }, updatedById: userId },
		});
	}

	private async requireMembers(
		tx: Prisma.TransactionClient,
		userIds: string[],
	) {
		const members = await tx.user.findMany({
			where: {
				id: { in: userIds },
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			select: { id: true },
		});
		if (members.length !== userIds.length)
			throw new ForbiddenException("只能选择当前工作区未停用的成员");
	}

	read(userId: string) {
		return this.run(userId, false, async (tx) => {
			const groups = await tx.customerPoolGroup.findMany({
				orderBy: [{ name: "asc" }, { id: "asc" }],
				include: {
					members: { orderBy: { userId: "asc" }, select: { userId: true } },
				},
			});
			const totals = await tx.$queryRaw<{ id: string; count: number }[]>`
				SELECT "poolGroupId" AS id, count(*)::int AS count FROM company
				WHERE "poolGroupId" IS NOT NULL GROUP BY "poolGroupId"
			`;
			const counts = new Map(totals.map((row) => [row.id, row.count]));
			return {
				settings: await this.settings(tx),
				groups: groups.map((group) => ({
					...group,
					_count: { companies: counts.get(group.id) ?? 0 },
				})),
			};
		});
	}

	members(userId: string) {
		return this.run(userId, false, (tx) =>
			tx.user.findMany({
				where: {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
				orderBy: [{ name: "asc" }, { id: "asc" }],
				select: { id: true, name: true, email: true },
			}),
		);
	}

	private async ownershipDecisions(
		tx: Prisma.TransactionClient,
		defaultGroupId: string | null,
		companyIds?: string[],
	) {
		const customers = schema
			.array(
				schema.object({
					id: schema.string(),
					poolGroupId: schema.string().nullable(),
					poolState: schema.enum(["PRIVATE", "PUBLIC"]),
					ownerId: schema.string().nullable(),
					followerIds: schema.array(schema.string()),
				}),
			)
			.parse(
				await tx.$queryRaw(Prisma.sql`
				SELECT c.id, c."poolGroupId", c."poolState", c."ownerId",
				COALESCE((SELECT jsonb_agg(f."userId") FROM "customerFollower" f WHERE f."companyId" = c.id), '[]'::jsonb) AS "followerIds"
				FROM company c WHERE NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = c.id)
				${companyIds ? Prisma.sql`AND c.id IN (${Prisma.join(companyIds)})` : Prisma.empty}
			`),
			);
		const groups = await tx.customerPoolGroup.findMany({
			select: { id: true, members: { select: { userId: true } } },
		});
		const members = await tx.user.findMany({
			where: {
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			select: { id: true },
		});
		return checkPoolOwnership(
			customers,
			groups.map((group) => ({
				id: group.id,
				userIds: group.members.map((member) => member.userId),
			})),
			members.map((member) => member.id),
			defaultGroupId,
		);
	}

	private ownershipSummary(decisions: ReturnType<typeof checkPoolOwnership>) {
		const reasons = new Map<PoolOwnershipReason, number>();
		for (const decision of decisions)
			for (const reason of decision.reasons)
				reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
		return {
			checked: decisions.length,
			ready: decisions.filter((decision) => decision.status === "READY").length,
			assignable: decisions.filter(
				(decision) => decision.status === "ASSIGNABLE",
			).length,
			review: decisions.filter((decision) => decision.status === "REVIEW")
				.length,
			reasons: [...reasons]
				.sort(([left], [right]) => left.localeCompare(right))
				.map(([reason, count]) => ({ reason, count })),
		};
	}

	ownershipCheck(userId: string) {
		return this.run(userId, false, async (tx) => {
			const settings = await this.settings(tx);
			const decisions = settings.enabled
				? await this.ownershipDecisions(tx, settings.defaultGroupId)
				: [];
			return {
				enabled: settings.enabled,
				settingsVersion: settings.version,
				...this.ownershipSummary(decisions),
			};
		});
	}

	private async reviewAccess(tx: Prisma.TransactionClient, userId: string) {
		const access = new AccessService(tx as Db);
		const effective = await access.effective(userId);
		const privateRead = await access.scope(userId, "company", "read");
		const privateWrite = await access.scope(userId, "company", "update");
		const readable: Prisma.CompanyWhereInput = {
			OR: [
				privateRead,
				...(grantScopes(effective.grants, "customer_pool", "read").includes(
					"all",
				)
					? [{ poolState: "PUBLIC" as const }]
					: []),
			],
		};
		const writable: Prisma.CompanyWhereInput = {
			OR: [
				privateWrite,
				...(grantScopes(effective.grants, "customer_pool", "update").includes(
					"all",
				)
					? [{ poolState: "PUBLIC" as const }]
					: []),
			],
		};
		return {
			readable,
			writable,
			context: {
				userId,
				grants: effective.grants,
				scopes: {
					Company: readable,
					CustomerPoolOwnershipReview: { company: { is: readable } },
				},
				writeScopes: {
					Company: writable,
					CustomerPoolOwnershipReview: { company: { is: readable } },
				},
			},
		};
	}

	ownershipReviews(
		userId: string,
		raw: z.input<typeof poolOrganizationOwnershipReviewsInput>,
	) {
		const input = poolOrganizationOwnershipReviewsInput.parse(raw);
		return this.run(userId, false, async (tx) => {
			const settings = await this.settings(tx);
			if (
				!settings.enabled ||
				(settings.requestedDuplicateScope !== "POOL_GROUP" &&
					settings.activeDuplicateScope !== "POOL_GROUP")
			)
				return {
					settingsVersion: settings.version,
					total: 0,
					page: input.page,
					items: [],
				};
			const access = await this.reviewAccess(tx, userId);
			return withAccess(access.context, async () => {
				const where: Prisma.CompanyWhereInput = {
					AND: [
						access.readable,
						{
							recycleEntry: null,
							poolOwnershipReview: { is: { status: "PENDING" } },
						},
					],
				};
				const total = await tx.company.count({ where });
				const companies = await tx.company.findMany({
					where,
					orderBy: { id: "asc" },
					skip: input.page * 50,
					take: 50,
					select: {
						id: true,
						name: true,
						customerNumber: true,
						ownerId: true,
						poolState: true,
						poolGroupId: true,
						poolVersion: true,
						followingVersion: true,
						updatedAt: true,
						followingMembers: { select: { userId: true } },
						poolOwnershipReview: { select: { version: true, createdAt: true } },
					},
				});
				const decisions = companies.length
					? await this.ownershipDecisions(
							tx,
							settings.defaultGroupId,
							companies.map((company) => company.id),
						)
					: [];
				const byId = new Map(
					decisions.map((decision) => [decision.companyId, decision]),
				);
				const writable = await tx.company.findMany({
					where: {
						id: { in: companies.map((company) => company.id) },
						AND: [access.writable],
					},
					select: { id: true },
				});
				const writableIds = new Set(writable.map((company) => company.id));
				const members = await tx.user.findMany({
					where: {
						members: { some: { organizationId: WORKSPACE_ID } },
						id: {
							in: [
								...new Set(
									companies.flatMap((company) => [
										...company.followingMembers.map((member) => member.userId),
										...(company.ownerId ? [company.ownerId] : []),
									]),
								),
							],
						},
					},
					select: { id: true, name: true, disabledAt: true },
				});
				const byMember = new Map(members.map((member) => [member.id, member]));
				const groups = await tx.customerPoolGroup.findMany({
					select: {
						id: true,
						name: true,
						members: { select: { userId: true } },
					},
				});
				return {
					settingsVersion: settings.version,
					total,
					page: input.page,
					items: companies.map((company) => {
						const followers = [
							...new Set([
								...company.followingMembers.map((member) => member.userId),
								...(company.ownerId ? [company.ownerId] : []),
							]),
						];
						return {
							companyId: company.id,
							canChangeGroup: writableIds.has(company.id),
							name: company.name,
							customerNumber: company.customerNumber,
							poolGroupId: company.poolGroupId,
							poolGroupName:
								groups.find((group) => group.id === company.poolGroupId)
									?.name ?? null,
							poolVersion: company.poolVersion,
							followingVersion: company.followingVersion,
							companyUpdatedAt: company.updatedAt.toISOString(),
							reviewVersion: company.poolOwnershipReview?.version ?? 0,
							createdAt: company.poolOwnershipReview?.createdAt ?? null,
							status: byId.get(company.id)?.status ?? "REVIEW",
							reasons: byId.get(company.id)?.reasons ?? [],
							followers: followers.map((id) => ({
								id,
								name: byMember.get(id)?.name ?? null,
								disabled: !byMember.has(id) || !!byMember.get(id)?.disabledAt,
								groups: groups
									.filter((group) =>
										group.members.some((member) => member.userId === id),
									)
									.map((group) => ({ id: group.id, name: group.name })),
							})),
						};
					}),
				};
			});
		});
	}

	ownershipResolve(
		userId: string,
		raw: z.input<typeof poolOrganizationOwnershipResolveInput>,
	) {
		const input = poolOrganizationOwnershipResolveInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const settings = await this.requireVersion(tx, input.settingsVersion);
			if (
				!settings.enabled ||
				(settings.requestedDuplicateScope !== "POOL_GROUP" &&
					settings.activeDuplicateScope !== "POOL_GROUP")
			)
				throw new ConflictException("没有待处理的公海归属重建");
			const access = await this.reviewAccess(tx, userId);
			return withAccess(access.context, async () => {
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						recycleEntry: null,
						AND: [
							access.readable,
							...(input.action === "RECHECK" ? [] : [access.writable]),
						],
					},
					select: {
						id: true,
						poolGroupId: true,
						updatedAt: true,
						poolVersion: true,
						followingVersion: true,
						ownerId: true,
						followingMembers: { select: { userId: true } },
						poolOwnershipReview: true,
					},
				});
				if (!company?.poolOwnershipReview)
					throw new NotFoundException("客户不存在或没有处理此审核的权限");
				if (
					company.poolOwnershipReview.status !== "PENDING" ||
					company.poolOwnershipReview.version !== input.reviewVersion ||
					company.updatedAt.toISOString() !== input.companyUpdatedAt ||
					company.poolVersion !== input.poolVersion ||
					company.followingVersion !== input.followingVersion
				)
					throw new ConflictException("客户或审核记录已变化，请重新加载");
				await tx.$queryRaw`SELECT id FROM company WHERE id = ${company.id} FOR UPDATE`;
				const followers = [
					...new Set([
						...company.followingMembers.map((member) => member.userId),
						...(company.ownerId ? [company.ownerId] : []),
					]),
				];
				let addedFollowerIds: string[] = [];
				if (input.action === "ADD_FOLLOWERS_TO_GROUP") {
					if (!company.poolGroupId || !followers.length)
						throw new ConflictException("请先设置客户公海组及有效跟进人");
					await this.requireMembers(tx, followers);
					const groupId = company.poolGroupId;
					const existing = await tx.customerPoolGroupMember.findMany({
						where: { groupId },
						select: { userId: true },
					});
					const existingIds = new Set(existing.map((member) => member.userId));
					addedFollowerIds = followers.filter((id) => !existingIds.has(id));
					if (addedFollowerIds.length) {
						await tx.customerPoolGroupMember.createMany({
							data: addedFollowerIds.map((memberId) => ({
								groupId,
								userId: memberId,
								addedById: userId,
							})),
							skipDuplicates: true,
						});
						await tx.customerPoolGroup.update({
							where: { id: company.poolGroupId },
							data: { version: { increment: 1 } },
						});
					}
				}
				if (input.action === "SET_GROUP") {
					if (
						!(await tx.customerPoolGroup.findUnique({
							where: { id: input.groupId },
							select: { id: true },
						}))
					)
						throw new NotFoundException("公海分组不存在");
					const count = await tx.company.updateMany({
						where: {
							id: company.id,
							updatedAt: company.updatedAt,
							poolVersion: input.poolVersion,
							followingVersion: input.followingVersion,
						},
						data: { poolGroupId: input.groupId, poolVersion: { increment: 1 } },
					});
					if (count.count !== 1)
						throw new ConflictException("客户归属已变化，请重新加载");
				}
				const [decision] = await this.ownershipDecisions(
					tx,
					settings.defaultGroupId,
					[company.id],
				);
				if (decision?.status !== "READY")
					throw new ConflictException("归属仍不一致，请检查跟进人和公海分组");
				if (input.action === "SET_GROUP")
					await recordManualCustomerPoolSelection(
						tx,
						userId,
						company.id,
						input.groupId,
					);
				const next = await this.advance(tx, userId, settings.version);
				const review = await tx.customerPoolOwnershipReview.update({
					where: {
						companyId: company.id,
						version: input.reviewVersion,
						status: "PENDING",
					},
					data: {
						status: "RESOLVED",
						version: { increment: 1 },
						resolvedById: userId,
						resolvedAt: new Date(),
					},
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer_pool_organizations.resolve",
						targetId: company.id,
						before: {
							poolGroupId: company.poolGroupId,
							reviewVersion: input.reviewVersion,
							settingsVersion: settings.version,
						},
						after: {
							action: input.action,
							poolGroupId: decision.suggestedGroupId,
							addedFollowerIds,
							reviewVersion: review.version,
							settingsVersion: next.version,
						},
					},
				});
				return { settingsVersion: next.version, reviewVersion: review.version };
			});
		});
	}

	ownershipRebuild(
		userId: string,
		raw: z.input<typeof poolOrganizationOwnershipRebuildInput>,
	) {
		const input = poolOrganizationOwnershipRebuildInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const before = await this.requireVersion(tx, input.settingsVersion);
			if (!before.enabled || !before.defaultGroupId)
				throw new ConflictException("请先启用公海分组并设置默认组");
			if (before.activeDuplicateScope !== "COMPANY")
				throw new ConflictException("请先恢复全公司判重，再重建归属");
			await tx.$queryRaw`
				SELECT c.id FROM company c
				WHERE NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = c.id)
				ORDER BY c.id FOR UPDATE
			`;
			const decisions = await this.ownershipDecisions(
				tx,
				before.defaultGroupId,
			);
			const settings = await tx.customerPoolOrganizationSettings.update({
				where: { id: WORKSPACE_ID, version: input.settingsVersion },
				data: {
					requestedDuplicateScope: "POOL_GROUP",
					version: { increment: 1 },
					updatedById: userId,
				},
			});
			const assignments = decisions
				.filter((decision) => decision.status === "ASSIGNABLE")
				.map((decision) => ({
					companyId: decision.companyId,
					groupId: decision.suggestedGroupId,
				}));
			const assigned = await tx.$executeRaw`
				UPDATE company c SET "poolGroupId" = a."groupId", "poolVersion" = c."poolVersion" + 1,
				"updatedAt" = CURRENT_TIMESTAMP
				FROM jsonb_to_recordset(${JSON.stringify(assignments)}::jsonb)
				AS a("companyId" text, "groupId" text)
				WHERE c.id = a."companyId" AND c."poolGroupId" IS NULL
			`;
			if (assigned !== assignments.length)
				throw new ConflictException("客户归属已变化，请重新检查");
			const reviews = decisions
				.filter((decision) => decision.status === "REVIEW")
				.map((decision) => ({
					companyId: decision.companyId,
					reasons: decision.reasons,
				}));
			const resolved = decisions
				.filter((decision) => decision.status !== "REVIEW")
				.map((decision) => ({ companyId: decision.companyId }));
			await tx.$executeRaw`
				UPDATE "customerPoolOwnershipReview" r SET status = 'RESOLVED',
				"resolvedById" = ${userId}, "resolvedAt" = CURRENT_TIMESTAMP,
				version = r.version + 1, "updatedAt" = CURRENT_TIMESTAMP
				WHERE r.status = 'PENDING' AND EXISTS (
					SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(resolved)}::jsonb)
					AS resolved("companyId" text) WHERE resolved."companyId" = r."companyId"
				)
			`;
			await tx.$executeRaw`
				INSERT INTO "customerPoolOwnershipReview"
				("companyId", "settingsVersion", status, reasons, version, "createdAt", "updatedAt")
				SELECT r."companyId", ${settings.version}, 'PENDING', r.reasons, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
				FROM jsonb_to_recordset(${JSON.stringify(reviews)}::jsonb) AS r("companyId" text, reasons jsonb)
				ON CONFLICT ("companyId") DO UPDATE SET
				"settingsVersion" = EXCLUDED."settingsVersion", status = 'PENDING', reasons = EXCLUDED.reasons,
				version = "customerPoolOwnershipReview".version + 1,
				"resolvedById" = NULL, "resolvedAt" = NULL, "updatedAt" = CURRENT_TIMESTAMP
			`;
			const summary = this.ownershipSummary(decisions);
			if (assignments.length)
				await tx.accessAudit.createMany({
					data: assignments.map((assignment) => ({
						actorId: userId,
						action: "customer_pool_organizations.assign",
						targetId: assignment.companyId,
						before: { poolGroupId: null },
						after: {
							poolGroupId: assignment.groupId,
							settingsVersion: settings.version,
						},
					})),
				});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_pool_organizations.rebuild",
					targetId: WORKSPACE_ID,
					before: {
						settingsVersion: before.version,
						activeDuplicateScope: before.activeDuplicateScope,
					},
					after: {
						settingsVersion: settings.version,
						activeDuplicateScope: settings.activeDuplicateScope,
						requestedDuplicateScope: settings.requestedDuplicateScope,
						...summary,
					},
				},
			});
			return { settingsVersion: settings.version, assigned, ...summary };
		});
	}

	ownershipCancel(
		userId: string,
		raw: z.input<typeof poolOrganizationOwnershipRebuildInput>,
	) {
		const input = poolOrganizationOwnershipRebuildInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const before = await this.requireVersion(tx, input.settingsVersion);
			if (before.activeDuplicateScope !== "COMPANY")
				throw new ConflictException("请先恢复全公司判重，再取消归属重建");
			if (before.requestedDuplicateScope !== "POOL_GROUP")
				throw new ConflictException("没有待处理的公海分组判重申请");
			const settings = await tx.customerPoolOrganizationSettings.update({
				where: { id: WORKSPACE_ID, version: input.settingsVersion },
				data: {
					requestedDuplicateScope: null,
					version: { increment: 1 },
					updatedById: userId,
				},
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_pool_organizations.cancel_rebuild",
					targetId: WORKSPACE_ID,
					before: {
						settingsVersion: before.version,
						requestedDuplicateScope: before.requestedDuplicateScope,
					},
					after: {
						settingsVersion: settings.version,
						requestedDuplicateScope: null,
						activeDuplicateScope: settings.activeDuplicateScope,
					},
				},
			});
			return { settingsVersion: settings.version };
		});
	}

	duplicateScope(
		userId: string,
		raw: z.input<typeof poolOrganizationDuplicateScopeInput>,
	) {
		const input = poolOrganizationDuplicateScopeInput.parse(raw);
		return this.run(
			userId,
			true,
			async (tx) => {
				const before = await this.requireVersion(tx, input.settingsVersion);
				if (before.activeDuplicateScope === input.scope)
					throw new ConflictException("当前判重范围已生效，请重新加载");
				let checked = 0;
				if (input.scope === "POOL_GROUP") {
					if (
						!before.enabled ||
						!before.defaultGroupId ||
						before.requestedDuplicateScope !== "POOL_GROUP"
					)
						throw new ConflictException("请先启用公海分组并完成客户归属重建");
					if (
						!(await tx.customerPoolGroup.findUnique({
							where: { id: before.defaultGroupId },
							select: { id: true },
						}))
					)
						throw new ConflictException("默认公海组已变化，请重新加载");
					await tx.$queryRaw`SELECT c.id FROM company c
					WHERE NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = c.id)
					ORDER BY c.id FOR UPDATE`;
					const decisions = await this.ownershipDecisions(
						tx,
						before.defaultGroupId,
					);
					const summary = this.ownershipSummary(decisions);
					if (summary.assignable || summary.review)
						throw new ConflictException(
							`仍有 ${summary.assignable + summary.review} 个客户归属需要处理，请重新检查和审核`,
						);
					const pending = await tx.$queryRaw<
						{ count: number }[]
					>`SELECT count(*)::int AS count
					FROM "customerPoolOwnershipReview" r WHERE r.status = 'PENDING'
					AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" e WHERE e."companyId" = r."companyId")`;
					if (pending[0]?.count)
						throw new ConflictException("仍有待审核的客户，请完成审核后再生效");
					checked = summary.checked;
				}
				const settings = await tx.customerPoolOrganizationSettings.update({
					where: { id: WORKSPACE_ID, version: input.settingsVersion },
					data: {
						activeDuplicateScope: input.scope,
						requestedDuplicateScope: null,
						version: { increment: 1 },
						updatedById: userId,
					},
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer_pool_organizations.duplicate_scope",
						targetId: WORKSPACE_ID,
						before: {
							settingsVersion: before.version,
							activeDuplicateScope: before.activeDuplicateScope,
							requestedDuplicateScope: before.requestedDuplicateScope,
						},
						after: {
							settingsVersion: settings.version,
							activeDuplicateScope: settings.activeDuplicateScope,
							requestedDuplicateScope: null,
							checked,
						},
					},
				});
				return {
					settingsVersion: settings.version,
					activeDuplicateScope: settings.activeDuplicateScope,
					checked,
				};
			},
			"manage_duplicate",
		);
	}

	create(
		userId: string,
		raw: z.input<typeof poolOrganizationGroupCreateInput>,
	) {
		const input = poolOrganizationGroupCreateInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			await this.requireVersion(tx, input.settingsVersion);
			await this.requireMembers(tx, input.userIds);
			const group = await tx.customerPoolGroup.create({
				data: {
					name: input.name,
					createdById: userId,
					members: {
						create: input.userIds.map((memberId) => ({
							userId: memberId,
							addedById: userId,
						})),
					},
				},
			});
			const settings = await this.advance(tx, userId, input.settingsVersion);
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_pool_group.create",
					targetId: group.id,
					after: {
						name: group.name,
						userIds: input.userIds,
						settingsVersion: settings.version,
					},
				},
			});
			return { group, settingsVersion: settings.version };
		});
	}

	save(userId: string, raw: z.input<typeof poolOrganizationGroupSaveInput>) {
		const input = poolOrganizationGroupSaveInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			await this.requireVersion(tx, input.settingsVersion);
			const before = await tx.customerPoolGroup.findUnique({
				where: { id: input.id },
				include: { members: { select: { userId: true } } },
			});
			if (!before) throw new NotFoundException("公海分组不存在");
			if (before.version !== input.version)
				throw new ConflictException("公海分组已变化，请重新加载");
			await this.requireMembers(tx, input.userIds);
			const removed = before.members
				.map((member) => member.userId)
				.filter((id) => !input.userIds.includes(id));
			if (removed.length) {
				const [affected] = await tx.$queryRaw<{ found: boolean }[]>(Prisma.sql`
					SELECT EXISTS (SELECT 1 FROM company c
					WHERE c."poolGroupId" = ${input.id} AND c."poolState" = 'PRIVATE'
					AND (c."ownerId" IN (${Prisma.join(removed)}) OR EXISTS (
						SELECT 1 FROM "customerFollower" f WHERE f."companyId" = c.id AND f."userId" IN (${Prisma.join(removed)})
					))) AS found
				`);
				if (!affected || affected.found)
					throw new ConflictException(
						"这些成员仍在跟进本组客户，请先调整客户跟进归属",
					);
			}
			const group = await tx.customerPoolGroup.update({
				where: { id: input.id, version: input.version },
				data: { name: input.name, version: { increment: 1 } },
			});
			await tx.customerPoolGroupMember.deleteMany({
				where: { groupId: input.id, userId: { notIn: input.userIds } },
			});
			const retained = new Set(before.members.map((member) => member.userId));
			const added = input.userIds.filter((id) => !retained.has(id));
			if (added.length)
				await tx.customerPoolGroupMember.createMany({
					data: added.map((memberId) => ({
						groupId: input.id,
						userId: memberId,
						addedById: userId,
					})),
				});
			const settings = await this.advance(tx, userId, input.settingsVersion);
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_pool_group.update",
					targetId: input.id,
					before: {
						name: before.name,
						userIds: before.members.map((member) => member.userId),
					},
					after: {
						name: group.name,
						userIds: input.userIds,
						settingsVersion: settings.version,
					},
				},
			});
			return { group, settingsVersion: settings.version };
		});
	}

	delete(
		userId: string,
		raw: z.input<typeof poolOrganizationGroupDeleteInput>,
	) {
		const input = poolOrganizationGroupDeleteInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const settings = await this.requireVersion(tx, input.settingsVersion);
			const group = await tx.customerPoolGroup.findUnique({
				where: { id: input.id },
			});
			if (!group) throw new NotFoundException("公海分组不存在");
			if (group.version !== input.version)
				throw new ConflictException("公海分组已变化，请重新加载");
			const [customers] = await tx.$queryRaw<{ found: boolean }[]>`
				SELECT EXISTS(SELECT 1 FROM company WHERE "poolGroupId" = ${input.id}) AS found
			`;
			if (settings.defaultGroupId === input.id || !customers || customers.found)
				throw new ConflictException("默认组或仍有客户的公海分组不能删除");
			await tx.customerPoolGroup.delete({
				where: { id: input.id, version: input.version },
			});
			const next = await this.advance(tx, userId, input.settingsVersion);
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_pool_group.delete",
					targetId: input.id,
					before: { name: group.name },
					after: { settingsVersion: next.version },
				},
			});
			return { deleted: true, settingsVersion: next.version };
		});
	}

	configure(
		userId: string,
		raw: z.input<typeof poolOrganizationConfigureInput>,
	) {
		const input = poolOrganizationConfigureInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const before = await this.requireVersion(tx, input.version);
			if (
				!input.enabled &&
				(before.activeDuplicateScope === "POOL_GROUP" ||
					before.requestedDuplicateScope === "POOL_GROUP")
			)
				throw new ConflictException(
					"请先恢复全公司判重并结束归属重建，再关闭公海分组",
				);
			if (
				input.defaultGroupId &&
				!(await tx.customerPoolGroup.findUnique({
					where: { id: input.defaultGroupId },
					select: { id: true },
				}))
			)
				throw new NotFoundException("默认公海分组不存在");
			const settings =
				before.version === 0
					? await tx.customerPoolOrganizationSettings.create({
							data: {
								id: WORKSPACE_ID,
								enabled: input.enabled,
								defaultGroupId: input.defaultGroupId,
								updatedById: userId,
							},
						})
					: await tx.customerPoolOrganizationSettings.update({
							where: { id: WORKSPACE_ID, version: input.version },
							data: {
								enabled: input.enabled,
								defaultGroupId: input.defaultGroupId,
								version: { increment: 1 },
								updatedById: userId,
							},
						});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_pool_organizations.configure",
					targetId: WORKSPACE_ID,
					before: {
						enabled: before.enabled,
						defaultGroupId: before.defaultGroupId,
					},
					after: {
						enabled: settings.enabled,
						defaultGroupId: settings.defaultGroupId,
						version: settings.version,
					},
				},
			});
			return settings;
		});
	}
}
