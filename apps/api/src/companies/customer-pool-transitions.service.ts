import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
} from "@crm/db/customer-capacity";
import {
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { InjectDatabase } from "../database/database.constants";
import {
	customerPoolClaimInput,
	customerPoolDetailInput,
	customerPoolReleaseInput,
} from "./customer-pool.contracts";
import {
	requireCustomerClaimAccess,
	requireCustomerClaimPermission,
	requireCustomerReleaseAccess,
	requireCustomerReleasePermission,
} from "./customer-pool-action-access";
import { customerPoolAutoReleaseInput } from "./customer-pool-auto-release.contracts";
import { customerPoolClaimCount } from "./customer-pool-claim-count";
import { customerPoolRuleCandidates } from "./customer-pool-rule-candidates";

@Injectable()
export class CustomerPoolTransitionsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async claim(userId: string, raw: z.infer<typeof customerPoolClaimInput>) {
		const input = customerPoolClaimInput.parse(raw);
		const requestHash = createHash("sha256")
			.update(
				JSON.stringify({
					kind: "CLAIM",
					companyId: input.companyId,
					version: input.version,
				}),
			)
			.digest("hex");
		try {
			return await this.db.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					await requireCustomerClaimPermission(tx as Db, userId);
					const receipt = await tx.customerPoolEvent.findUnique({
						where: {
							actorId_requestId: {
								actorId: userId,
								requestId: input.requestId,
							},
						},
					});
					if (receipt) {
						if (receipt.kind !== "CLAIM" || receipt.requestHash !== requestHash)
							throw new ConflictException("同一请求编号已用于其他操作");
						return {
							eventId: receipt.id,
							companyId: receipt.companyId,
							poolVersion: receipt.poolVersion,
							kind: receipt.kind,
						};
					}
					const company = await requireCustomerClaimAccess(
						tx as Db,
						userId,
						input.companyId,
					);
					if (company.poolVersion !== input.version)
						throw new ConflictException("客户公海状态已变更，请重新加载");
					const settings = await tx.customerPoolSettings.findUnique({
						where: { id: WORKSPACE_ID },
					});
					if (!settings) throw new ConflictException("请先完成公海配置");
					const now = new Date();
					if (
						settings.cooldownEnabled &&
						company.poolPreviousOwnerId === userId &&
						company.poolEnteredAt &&
						settings.cooldownDays &&
						now.getTime() <
							company.poolEnteredAt.getTime() +
								settings.cooldownDays * 86_400_000
					)
						throw new ConflictException("该客户仍在领取冷却期内");
					const limit = await tx.customerPoolClaimLimit.findUnique({
						where: { userId },
					});
					if (limit) {
						const count = await customerPoolClaimCount(
							tx as Db,
							userId,
							limit.period,
							settings.timezone,
							now,
						);
						if (count >= BigInt(limit.quantity))
							throw new ConflictException("已达到当前周期的公海领取上限");
					}
					await assertCustomerCapacityAvailable(tx, userId);
					const updated = await tx.company.updateMany({
						where: {
							id: company.id,
							poolState: "PUBLIC",
							ownerId: null,
							poolVersion: input.version,
						},
						data: {
							poolState: "PRIVATE",
							ownerId: userId,
							poolVersion: { increment: 1 },
							followingVersion: { increment: 1 },
						},
					});
					if (updated.count !== 1)
						throw new ConflictException("客户公海状态已变更，请重新加载");
					await tx.customerFollower.deleteMany({
						where: { companyId: company.id },
					});
					await tx.customerFollower.create({
						data: { companyId: company.id, userId, grantedById: userId },
					});
					await assertStoredCustomerPoolOwnership(tx, company.id);
					const event = await tx.customerPoolEvent.create({
						data: {
							companyId: company.id,
							kind: "CLAIM",
							actorId: userId,
							nextOwnerId: userId,
							previousOwnerId: company.poolPreviousOwnerId,
							requestId: input.requestId,
							requestHash,
							settingsVersion: settings.version,
							poolVersion: input.version + 1,
							createdAt: now,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer.pool.claim",
							targetId: company.id,
							before: {
								poolState: "PUBLIC",
								ownerId: null,
								poolVersion: input.version,
							},
							after: {
								poolState: "PRIVATE",
								ownerId: userId,
								poolVersion: event.poolVersion,
								eventId: event.id,
							},
						},
					});
					return {
						eventId: event.id,
						companyId: event.companyId,
						poolVersion: event.poolVersion,
						kind: event.kind,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (failure) {
			if (failure instanceof CustomerDuplicateScopeError)
				throw new ConflictException(failure.message);
			if (failure instanceof CustomerCapacityExceededError)
				throw new ConflictException(failure.message);
			if (
				failure instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(failure.code)
			)
				throw new ConflictException("客户公海状态或请求已变更，请重新加载");
			throw failure;
		}
	}

	async claimConfiguration(userId: string, companyId: string) {
		const input = customerPoolDetailInput.parse({ companyId });
		return this.db.$transaction(
			async (tx) => {
				const company = await requireCustomerClaimAccess(
					tx as Db,
					userId,
					input.companyId,
				);
				const [settings, limit] = await Promise.all([
					tx.customerPoolSettings.findUnique({
						where: { id: WORKSPACE_ID },
						select: {
							version: true,
							timezone: true,
							cooldownEnabled: true,
							cooldownDays: true,
							showHistoricalDealsAfterClaim: true,
						},
					}),
					tx.customerPoolClaimLimit.findUnique({
						where: { userId },
						select: { quantity: true, period: true, version: true },
					}),
				]);
				if (!settings) throw new ConflictException("请先完成公海配置");
				return {
					companyId: company.id,
					poolVersion: company.poolVersion,
					settings,
					limit,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async autoRelease(
		raw: z.infer<typeof customerPoolAutoReleaseInput>,
		executionLease?: { id: string; version: number; leaseId: string },
	) {
		const input = customerPoolAutoReleaseInput.parse(raw);
		const requestHash = createHash("sha256")
			.update(
				JSON.stringify({
					kind: "AUTO_RELEASE",
					...input,
					requestId: undefined,
				}),
			)
			.digest("hex");
		try {
			return await this.db.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					const rule = await tx.customerPoolRule.findUnique({
						where: { id: input.ruleId },
					});
					if (!rule) throw new ConflictException("公海规则已删除");
					const userId = rule.configuredById;
					const access = await requireCustomerReleasePermission(
						tx as Db,
						userId,
					);
					const permission = await access.effective(userId);
					if (
						permission.enabled &&
						!grantScopes(
							permission.grants,
							"settings",
							"manage_customer",
						).includes("all")
					)
						throw new ForbiddenException("规则配置者已失去公海管理权限");
					if (executionLease) {
						const leaseNow = new Date();
						const lease = await tx.customerPoolRuleRun.updateMany({
							where: {
								id: executionLease.id,
								version: executionLease.version,
								leaseId: executionLease.leaseId,
								status: "RUNNING",
								ruleId: input.ruleId,
								ruleVersion: input.ruleVersion,
								leaseUntil: { gt: leaseNow },
							},
							data: { leaseUntil: new Date(leaseNow.getTime() + 60_000) },
						});
						if (lease.count !== 1)
							throw new ConflictException("公海作业租约已失效");
					}
					const receipt = await tx.customerPoolEvent.findUnique({
						where: {
							actorId_requestId: {
								actorId: userId,
								requestId: input.requestId,
							},
						},
					});
					if (receipt) {
						if (
							receipt.kind !== "AUTO_RELEASE" ||
							receipt.requestHash !== requestHash
						)
							throw new ConflictException("同一请求编号已用于其他操作");
						return {
							eventId: receipt.id,
							companyId: receipt.companyId,
							poolVersion: receipt.poolVersion,
							kind: receipt.kind,
						};
					}
					if (rule.version !== input.ruleVersion)
						throw new ConflictException("公海规则已变更，请重新加载");
					const now = new Date();
					const fresh = await customerPoolRuleCandidates(
						tx as Db,
						rule.id,
						now,
						1,
						undefined,
						input.companyId,
					);
					if (
						fresh.ruleVersion !== input.ruleVersion ||
						!fresh.candidates.length
					)
						throw new ConflictException("客户已不符合当前移入规则");
					const company = await requireCustomerReleaseAccess(
						tx as Db,
						userId,
						input.companyId,
					);
					if (company.poolVersion !== input.poolVersion)
						throw new ConflictException("客户公海状态已变更，请重新加载");
					const settings = await tx.customerPoolSettings.findUnique({
						where: { id: WORKSPACE_ID },
					});
					if (!settings) throw new ConflictException("请先完成公海配置");
					const updated = await tx.company.updateMany({
						where: {
							id: company.id,
							poolState: "PRIVATE",
							ownerId: company.ownerId,
							poolVersion: company.poolVersion,
						},
						data: {
							poolState: "PUBLIC",
							ownerId: null,
							poolPreviousOwnerId: company.ownerId,
							poolEnteredAt: now,
							poolEntryMethod: "RULE",
							poolVersion: { increment: 1 },
							followingVersion: { increment: 1 },
						},
					});
					if (updated.count !== 1)
						throw new ConflictException("客户公海状态已变更，请重新加载");
					await tx.customerFollower.deleteMany({
						where: { companyId: company.id },
					});
					const event = await tx.customerPoolEvent.create({
						data: {
							companyId: company.id,
							kind: "AUTO_RELEASE",
							actorId: userId,
							requestId: input.requestId,
							requestHash,
							previousOwnerId: company.ownerId,
							nextOwnerId: null,
							ruleId: rule.id,
							settingsVersion: settings.version,
							poolVersion: company.poolVersion + 1,
							createdAt: now,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer.pool.auto_release",
							targetId: company.id,
							before: {
								poolState: "PRIVATE",
								ownerId: company.ownerId,
								poolVersion: company.poolVersion,
							},
							after: {
								poolState: "PUBLIC",
								ownerId: null,
								poolVersion: event.poolVersion,
								eventId: event.id,
								ruleId: rule.id,
								ruleVersion: rule.version,
							},
						},
					});
					return {
						eventId: event.id,
						companyId: event.companyId,
						poolVersion: event.poolVersion,
						kind: event.kind,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (failure) {
			if (
				failure instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(failure.code)
			)
				throw new ConflictException("客户公海状态或请求已变更，请重新加载");
			throw failure;
		}
	}

	async releaseOptions(userId: string, companyId: string) {
		return this.db.$transaction(
			async (tx) => {
				const company = await requireCustomerReleaseAccess(
					tx as Db,
					userId,
					companyId,
				);
				const settings = await tx.customerPoolSettings.findUnique({
					where: { id: WORKSPACE_ID },
					select: { releaseReasonRequired: true },
				});
				if (!settings) throw new ConflictException("请先完成公海配置");
				const reasons = await tx.customerPoolReason.findMany({
					select: { id: true, name: true },
					orderBy: [{ position: "asc" }, { id: "asc" }],
				});
				return {
					companyId: company.id,
					version: company.poolVersion,
					reasonRequired: settings.releaseReasonRequired,
					reasons,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async release(userId: string, raw: z.infer<typeof customerPoolReleaseInput>) {
		const input = customerPoolReleaseInput.parse(raw);
		const requestHash = createHash("sha256")
			.update(
				JSON.stringify({
					kind: "RELEASE",
					companyId: input.companyId,
					version: input.version,
					reasonId: input.reasonId,
				}),
			)
			.digest("hex");
		try {
			return await this.db.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					await requireCustomerReleasePermission(tx as Db, userId);
					const previous = await tx.customerPoolEvent.findUnique({
						where: {
							actorId_requestId: {
								actorId: userId,
								requestId: input.requestId,
							},
						},
					});
					if (previous) {
						if (
							previous.requestHash !== requestHash ||
							previous.kind !== "RELEASE"
						)
							throw new ConflictException("同一请求编号已用于其他操作");
						return {
							eventId: previous.id,
							companyId: previous.companyId,
							poolVersion: previous.poolVersion,
							kind: previous.kind,
						};
					}
					const company = await requireCustomerReleaseAccess(
						tx as Db,
						userId,
						input.companyId,
					);
					if (company.poolVersion !== input.version)
						throw new ConflictException("客户公海状态已变更，请重新加载");
					const settings = await tx.customerPoolSettings.findUnique({
						where: { id: WORKSPACE_ID },
					});
					if (!settings) throw new ConflictException("请先完成公海配置");
					if (settings.releaseReasonRequired && !input.reasonId)
						throw new BadRequestException("请选择移入公海原因");
					const reason = input.reasonId
						? await tx.customerPoolReason.findUnique({
								where: { id: input.reasonId },
							})
						: null;
					if (input.reasonId && !reason)
						throw new NotFoundException("移入公海原因不存在，请重新选择");
					const now = new Date();
					const updated = await tx.company.updateMany({
						where: {
							id: company.id,
							poolState: "PRIVATE",
							poolVersion: company.poolVersion,
							ownerId: company.ownerId,
						},
						data: {
							poolState: "PUBLIC",
							ownerId: null,
							poolPreviousOwnerId: company.ownerId,
							poolEnteredAt: now,
							poolEntryMethod: "MANUAL",
							poolVersion: { increment: 1 },
							followingVersion: { increment: 1 },
						},
					});
					if (updated.count !== 1)
						throw new ConflictException("客户公海状态已变更，请重新加载");
					await tx.customerFollower.deleteMany({
						where: { companyId: company.id },
					});
					const event = await tx.customerPoolEvent.create({
						data: {
							companyId: company.id,
							kind: "RELEASE",
							actorId: userId,
							requestId: input.requestId,
							requestHash,
							previousOwnerId: company.ownerId,
							nextOwnerId: null,
							reasonId: reason?.id ?? null,
							reasonName: reason?.name ?? null,
							settingsVersion: settings.version,
							poolVersion: company.poolVersion + 1,
							createdAt: now,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer.pool.release",
							targetId: company.id,
							before: {
								poolState: "PRIVATE",
								ownerId: company.ownerId,
								poolVersion: company.poolVersion,
							},
							after: {
								poolState: "PUBLIC",
								ownerId: null,
								poolVersion: event.poolVersion,
								eventId: event.id,
							},
						},
					});
					return {
						eventId: event.id,
						companyId: event.companyId,
						poolVersion: event.poolVersion,
						kind: event.kind,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (failure) {
			if (
				failure instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(failure.code)
			)
				throw new ConflictException("客户公海状态或请求已变更，请重新加载");
			throw failure;
		}
	}
}
