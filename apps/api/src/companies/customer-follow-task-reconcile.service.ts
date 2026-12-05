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
export class CustomerFollowTaskReconcileService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	reconcile(taskId: string, now: Date) {
		if (!taskId.trim() || !Number.isFinite(now.getTime()))
			throw new BadRequestException("任务或检查时间无效");
		return customerFollowTaskTransaction(() =>
			this.db.$transaction(
				async (tx) => {
					const task = await tx.customerFollowTask.findUnique({
						where: { id: taskId },
						include: { rule: true },
					});
					if (task?.status !== "PENDING") return { changed: false };
					const cancel = async (reason: string) => {
						const result = await tx.customerFollowTask.updateMany({
							where: { id: task.id, version: task.version, status: "PENDING" },
							data: { status: "CANCELED", version: { increment: 1 } },
						});
						if (result.count !== 1)
							throw new ConflictException("跟进任务已变更");
						await tx.accessAudit.create({
							data: {
								actorId: task.rule.configuredById,
								action: "customer_follow_task.cancel",
								targetId: task.id,
								before: { status: task.status, version: task.version },
								after: { status: "CANCELED", reason },
							},
						});
						return { changed: true, status: "CANCELED" as const };
					};
					if (!task.companyId || !task.rule.enabled || task.rule.deletedAt)
						return cancel("RULE_OR_CUSTOMER_UNAVAILABLE");
					const authorization = await customerFollowTaskAuthorizedScope(
						tx as Db,
						task.rule,
						task.executorId,
					);
					if (!authorization.allowed) return cancel(authorization.reason);
					const scope = authorization.scope;
					const company = await tx.company.findFirst({
						where: { AND: [{ id: task.companyId }, scope] },
						select: { id: true },
					});
					if (!company) return cancel("CUSTOMER_SCOPE_OR_TARGET_CHANGED");
					const settings = await tx.customerFollowRuleSettings.findUnique({
						where: { section: "FOLLOW_UP" },
					});
					if (!settings) throw new ConflictException("尚未配置客户跟进规则");
					if (
						task.settingsVersion !== null &&
						task.settingsVersion !== settings.version
					)
						return cancel("FOLLOW_UP_SETTINGS_CHANGED");
					const input = customerFollowRulesSaveInput.parse({
						section: "FOLLOW_UP",
						version: settings.version,
						events: settings.events,
					});
					if (input.section !== "FOLLOW_UP")
						throw new ConflictException("跟进规则配置无效");
					const fact = await customerLatestFollowUpFact(
						tx,
						company.id,
						scope,
						input.events,
						now,
					);
					if (!fact || fact.at <= task.basisAt) return { changed: false };
					const result = await tx.customerFollowTask.updateMany({
						where: { id: task.id, version: task.version, status: "PENDING" },
						data: {
							status: "COMPLETED",
							completedAt: fact.at,
							completionSource: fact.source,
							version: { increment: 1 },
						},
					});
					if (result.count !== 1) throw new ConflictException("跟进任务已变更");
					await tx.accessAudit.create({
						data: {
							actorId: task.executorId,
							action: "customer_follow_task.complete",
							targetId: task.id,
							before: { status: task.status, version: task.version },
							after: {
								status: "COMPLETED",
								source: fact.source,
								recordId: fact.recordId,
								completedAt: fact.at.toISOString(),
								settingsVersion: settings.version,
							},
						},
					});
					return { changed: true, status: "COMPLETED" as const };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			),
		);
	}
}
