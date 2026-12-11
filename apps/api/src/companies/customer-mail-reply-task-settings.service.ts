import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { lockAssignmentRoles } from "@crm/db/access-role-lifecycle";
import { customerMailReplyTaskRuleSaveInput } from "@crm/db/customer-mail-reply-task-contracts";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerFollowTaskRuleDeleteInput,
	customerFollowTaskRuleListInput,
	customerFollowTaskTarget,
} from "./customer-follow-task.contracts";
import { customerSourceTargetWhere } from "./customer-source-value";
import { assertCustomerTaskBusinessTypes } from "./customer-task-business-types";

@Injectable()
export class CustomerMailReplyTaskSettingsService {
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
						const access = await new AccessService(tx as Db).effective(userId);
						if (
							!access.enabled ||
							!grantScopes(
								access.grants,
								"settings",
								manage ? "manage_customer" : "read",
							).includes("all")
						)
							throw new ForbiddenException(
								"没有访问邮件回复任务规则配置的权限",
							);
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
				throw new ConflictException("邮件回复任务规则已变更，请重新加载");
			throw error;
		}
	}
	options(userId: string) {
		return this.run(userId, false, async (tx) => {
			const [
				roles,
				stages,
				members,
				sources,
				configuredSources,
				businessTypes,
			] = await Promise.all([
				tx.accessRole.findMany({
					select: { id: true, name: true },
					orderBy: [{ name: "asc" }, { id: "asc" }],
				}),
				tx.customerStage.findMany({
					select: { id: true, name: true },
					orderBy: [{ position: "asc" }, { id: "asc" }],
				}),
				tx.member.findMany({
					where: {
						organizationId: WORKSPACE_ID,
						role: { in: ["owner", "admin", "member"] },
						user: { is: { disabledAt: null } },
					},
					select: { user: { select: { id: true, name: true } } },
					orderBy: { userId: "asc" },
				}),
				tx.customerSource.findMany({
					where: {
						OR: [
							customerSourceTargetWhere("LEAD", true),
							customerSourceTargetWhere("CUSTOMER", true),
						],
					},
					select: { name: true },
					orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
				}),
				tx.customerSource.count({
					where: {
						OR: [
							customerSourceTargetWhere("LEAD"),
							customerSourceTargetWhere("CUSTOMER"),
						],
					},
				}),
				tx.customerBusinessType.findMany({
					select: { id: true, name: true },
					orderBy: [{ position: "asc" }, { id: "asc" }],
				}),
			]);
			return {
				roles,
				stages,
				businessTypes,
				members: members.map((member) => member.user),
				sources: { configured: configuredSources > 0, rows: sources },
			};
		});
	}
	list(userId: string, raw: z.input<typeof customerFollowTaskRuleListInput>) {
		const input = customerFollowTaskRuleListInput.parse(raw);
		return this.run(userId, false, async (tx) => {
			const where: Prisma.CustomerMailReplyTaskRuleWhereInput = {
				deletedAt: null,
				...(input.q
					? {
							OR: [
								{ name: { contains: input.q, mode: "insensitive" } },
								{ description: { contains: input.q, mode: "insensitive" } },
							],
						}
					: {}),
			};
			const [rows, total] = await Promise.all([
				tx.customerMailReplyTaskRule.findMany({
					where,
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
				}),
				tx.customerMailReplyTaskRule.count({ where }),
			]);
			const creators = await tx.user.findMany({
				where: { id: { in: [...new Set(rows.map((row) => row.createdById))] } },
				select: { id: true, name: true },
			});
			const creatorsById = new Map(
				creators.map((creator) => [creator.id, creator]),
			);
			return {
				rows: rows.map((row) => {
					const target = customerFollowTaskTarget.safeParse(row.target);
					return {
						...row,
						creator: creatorsById.get(row.createdById) ?? null,
						target: target.success ? target.data : null,
						targetInvalid: !target.success,
					};
				}),
				total,
			};
		});
	}
	save(
		userId: string,
		raw: z.input<typeof customerMailReplyTaskRuleSaveInput>,
	) {
		const input = customerMailReplyTaskRuleSaveInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const roleIds =
				input.executors.mode === "ROLE" ? input.executors.roleIds : [];
			const memberIds =
				input.executors.mode === "MEMBER" ? input.executors.memberIds : [];
			if (
				memberIds.length &&
				(await tx.member.count({
					where: {
						organizationId: WORKSPACE_ID,
						userId: { in: memberIds },
						role: { in: ["owner", "admin", "member"] },
						user: { is: { disabledAt: null } },
					},
				})) !== memberIds.length
			)
				throw new ConflictException(
					"执行人同事已停用或不再属于工作区，请重新选择",
				);
			if ((await lockAssignmentRoles(tx, roleIds)).length !== roleIds.length)
				throw new ConflictException("执行人角色已删除，请重新选择");
			const stageIds =
				input.target.mode === "ALL"
					? []
					: [
							...new Set(
								input.target.conditions
									.filter(
										(condition) =>
											condition.field === "customerStageId" &&
											condition.value !== null,
									)
									.flatMap((condition) =>
										condition.value === null ? [] : [condition.value],
									),
							),
						];
			if (
				stageIds.length &&
				(await tx.customerStage.count({ where: { id: { in: stageIds } } })) !==
					stageIds.length
			)
				throw new ConflictException("客户阶段已删除，请重新选择");
			await assertCustomerTaskBusinessTypes(tx, input.target);
			const data = {
				name: input.name,
				description: input.description,
				enabled: input.enabled,
				roleIds,
				executorMode: input.executors.mode,
				memberIds,
				target: input.target,
				deadlineMinutes: input.deadline.hours * 60 + input.deadline.minutes,
				effectiveTime: input.effectiveTime,
				reminderMinutes: input.reminderMinutes,
				filterAutoReplies: input.filterAutoReplies,
				configuredById: userId,
			};
			const before =
				input.mode === "update"
					? await tx.customerMailReplyTaskRule.findFirst({
							where: { id: input.id, version: input.version, deletedAt: null },
						})
					: null;
			if (input.mode === "update" && !before)
				throw new ConflictException("邮件回复任务规则已变更，请重新加载");
			let after: Prisma.CustomerMailReplyTaskRuleGetPayload<
				Record<string, never>
			>;
			if (input.mode === "create")
				after = await tx.customerMailReplyTaskRule.create({
					data: { ...data, createdById: userId },
				});
			else {
				const changed = await tx.customerMailReplyTaskRule.updateMany({
					where: { id: input.id, version: input.version, deletedAt: null },
					data: { ...data, version: { increment: 1 } },
				});
				if (changed.count !== 1)
					throw new ConflictException("邮件回复任务规则已变更，请重新加载");
				after = await tx.customerMailReplyTaskRule.findUniqueOrThrow({
					where: { id: input.id },
				});
			}
			const beforeTarget = before
				? customerFollowTaskTarget.safeParse(before.target)
				: null;
			const executionChanged =
				before !== null &&
				(before.enabled !== after.enabled ||
					JSON.stringify(before.effectiveTime) !==
						JSON.stringify(after.effectiveTime) ||
					before.deadlineMinutes !== after.deadlineMinutes ||
					before.reminderMinutes !== after.reminderMinutes ||
					before.filterAutoReplies !== after.filterAutoReplies ||
					before.executorMode !== after.executorMode ||
					JSON.stringify([...before.memberIds].sort()) !==
						JSON.stringify([...after.memberIds].sort()) ||
					JSON.stringify([...before.roleIds].sort()) !==
						JSON.stringify([...after.roleIds].sort()) ||
					!beforeTarget?.success ||
					JSON.stringify(beforeTarget.success ? beforeTarget.data : null) !==
						JSON.stringify(input.target));
			const canceled =
				executionChanged || !after.enabled
					? await tx.customerMailReplyTask.updateMany({
							where: { ruleId: after.id, status: "PENDING" },
							data: { status: "CANCELED", version: { increment: 1 } },
						})
					: { count: 0 };
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_mail_reply_task_rule.save",
					targetId: after.id,
					before: before
						? {
								version: before.version,
								enabled: before.enabled,
								roleIds: before.roleIds,
								memberIds: before.memberIds,
								executorMode: before.executorMode,
								effectiveTime: before.effectiveTime,
								target: before.target,
								deadlineMinutes: before.deadlineMinutes,
								reminderMinutes: before.reminderMinutes,
								filterAutoReplies: before.filterAutoReplies,
							}
						: Prisma.DbNull,
					after: {
						version: after.version,
						enabled: after.enabled,
						roleIds: after.roleIds,
						memberIds: after.memberIds,
						executorMode: after.executorMode,
						effectiveTime: after.effectiveTime,
						target: after.target,
						deadlineMinutes: after.deadlineMinutes,
						reminderMinutes: after.reminderMinutes,
						filterAutoReplies: after.filterAutoReplies,
						canceledTasks: canceled.count,
					},
				},
			});
			return after;
		});
	}
	delete(
		userId: string,
		raw: z.input<typeof customerFollowTaskRuleDeleteInput>,
	) {
		const input = customerFollowTaskRuleDeleteInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const before = await tx.customerMailReplyTaskRule.findFirst({
				where: { ...input, deletedAt: null },
			});
			if (!before)
				throw new ConflictException("邮件回复任务规则已变更，请重新加载");
			const changed = await tx.customerMailReplyTaskRule.updateMany({
				where: { ...input, deletedAt: null },
				data: {
					deletedAt: new Date(),
					enabled: false,
					version: { increment: 1 },
				},
			});
			if (changed.count !== 1)
				throw new ConflictException("邮件回复任务规则已变更，请重新加载");
			const canceled = await tx.customerMailReplyTask.updateMany({
				where: { ruleId: input.id, status: "PENDING" },
				data: { status: "CANCELED", version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_mail_reply_task_rule.delete",
					targetId: input.id,
					before: { version: before.version },
					after: { deleted: true, canceledTasks: canceled.count },
				},
			});
			return { deleted: true, canceledTasks: canceled.count };
		});
	}
}
