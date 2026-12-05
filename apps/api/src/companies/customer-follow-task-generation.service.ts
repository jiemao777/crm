import { type Db, Prisma } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Injectable,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { customerFollowRulesSaveInput } from "./customer-follow-rules.contracts";
import { customerFollowTaskAuthorizedScope } from "./customer-follow-task-scope";
import { customerFollowTaskTransaction } from "./customer-follow-task-transaction";
import { customerLatestFollowUpFact } from "./customer-follow-up-latest-fact";

@Injectable()
export class CustomerFollowTaskGenerationService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	generate(ruleId: string, companyId: string, executorId: string, now: Date) {
		if (
			[ruleId, companyId, executorId].some(
				(id) => !id.trim() || id.length > 100,
			) ||
			!Number.isFinite(now.getTime())
		)
			throw new BadRequestException("任务生成参数无效");
		return customerFollowTaskTransaction(() =>
			this.db.$transaction(
				async (tx) => {
					const rule = await tx.customerFollowTaskRule.findUnique({
						where: { id: ruleId },
					});
					if (!rule?.enabled || rule.deletedAt)
						return { created: false, reason: "RULE_UNAVAILABLE" };
					const authorization = await customerFollowTaskAuthorizedScope(
						tx as Db,
						rule,
						executorId,
					);
					if (!authorization.allowed)
						return { created: false, reason: authorization.reason };
					const company = await tx.company.findFirst({
						where: { AND: [{ id: companyId }, authorization.scope] },
						select: { id: true },
					});
					if (!company)
						return {
							created: false,
							reason: "CUSTOMER_SCOPE_OR_TARGET_CHANGED",
						};
					const settings = await tx.customerFollowRuleSettings.findUnique({
						where: { section: "FOLLOW_UP" },
					});
					if (!settings) throw new ConflictException("尚未配置客户跟进规则");
					const selection = customerFollowRulesSaveInput.parse({
						section: "FOLLOW_UP",
						version: settings.version,
						events: settings.events,
					});
					if (selection.section !== "FOLLOW_UP")
						throw new ConflictException("跟进规则配置无效");
					const fact = await customerLatestFollowUpFact(
						tx,
						company.id,
						authorization.scope,
						selection.events,
						now,
					);
					if (!fact)
						return { created: false, reason: "MISSING_FOLLOW_UP_BASELINE" };
					const existing = await tx.customerFollowTask.findFirst({
						where: {
							ruleId,
							companyId,
							executorId,
							basisAt: fact.at,
							status: { not: "CANCELED" },
						},
						select: { id: true, ruleVersion: true, settingsVersion: true },
					});
					if (existing)
						return {
							created: false,
							reason: "EXISTING_CYCLE",
							taskId: existing.id,
						};
					const dueAt = new Date(fact.at.getTime() + rule.days * 86400000);
					const reminderAt = new Date(
						dueAt.getTime() - rule.reminderDays * 86400000,
					);
					if (
						!Number.isFinite(dueAt.getTime()) ||
						!Number.isFinite(reminderAt.getTime())
					)
						throw new ConflictException("任务期限超出有效时间范围");
					const task = await tx.customerFollowTask.create({
						data: {
							ruleId,
							companyId,
							executorId,
							ruleVersion: rule.version,
							settingsVersion: settings.version,
							basisAt: fact.at,
							dueAt,
							reminderAt,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: rule.configuredById,
							action: "customer_follow_task.create",
							targetId: task.id,
							after: {
								ruleId,
								ruleVersion: rule.version,
								settingsVersion: settings.version,
								companyId,
								executorId,
								source: fact.source,
								recordId: fact.recordId,
								basisAt: fact.at.toISOString(),
								dueAt: dueAt.toISOString(),
								reminderAt: reminderAt.toISOString(),
							},
						},
					});
					return { created: true, taskId: task.id };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			),
		);
	}
}
