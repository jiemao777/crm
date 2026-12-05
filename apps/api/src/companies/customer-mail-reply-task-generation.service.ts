import { type Db, Prisma } from "@crm/db";
import { customerMailReplyTiming } from "@crm/db/customer-mail-reply-task-timing";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { customerFollowTaskTransaction } from "./customer-follow-task-transaction";
import { customerMailReplyTaskAuthorizedScope } from "./customer-mail-reply-task-scope";

@Injectable()
export class CustomerMailReplyTaskGenerationService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	generate(ruleId: string, sourceSyncId: string, executorId: string) {
		if (
			[ruleId, sourceSyncId, executorId].some(
				(id) => !id.trim() || id.length > 100,
			)
		)
			throw new BadRequestException("邮件任务生成参数无效");
		return customerFollowTaskTransaction(() =>
			this.db.$transaction(
				async (tx) => {
					const rule = await tx.customerMailReplyTaskRule.findUnique({
						where: { id: ruleId },
					});
					if (!rule?.enabled || rule.deletedAt)
						return { created: false as const, reason: "RULE_UNAVAILABLE" };
					const event = await tx.customerMailReplyEvent.findUnique({
						where: { sourceSyncId },
						include: {
							sourceSync: {
								include: {
									message: {
										select: {
											id: true,
											rfcMessageId: true,
											direction: true,
											autoResponse: true,
											deletedAt: true,
											thread: { select: { id: true, companyId: true } },
										},
									},
								},
							},
						},
					});
					if (
						!event ||
						(event.sourceSync.direction ??
							event.sourceSync.message.direction) !== "INBOUND" ||
						event.sourceSync.message.deletedAt
					)
						return { created: false as const, reason: "SOURCE_UNAVAILABLE" };
					if (rule.filterAutoReplies && event.sourceSync.message.autoResponse)
						return { created: false as const, reason: "AUTO_REPLY_FILTERED" };
					const timing = customerMailReplyTiming({
						receivedAt: event.receivedAt,
						effectiveTime: rule.effectiveTime,
						deadlineMinutes: rule.deadlineMinutes,
						reminderMinutes: rule.reminderMinutes,
					});
					if (!timing.eligible)
						return { created: false as const, reason: timing.reason };
					const sync = event.sourceSync;
					const companyId = sync.message.thread.companyId;
					if (!companyId)
						return { created: false as const, reason: "CUSTOMER_UNLINKED" };
					const authorization = await customerMailReplyTaskAuthorizedScope(
						tx as Db,
						rule,
						executorId,
						{
							messageId: sync.messageId,
							mailboxAccountId: sync.mailboxAccountId,
							ownerId: sync.userId,
						},
					);
					if (!authorization.allowed)
						return { created: false as const, reason: authorization.reason };
					if (
						!(await customerTaskIsActive(
							tx,
							{ companyId, emailThreadId: sync.message.thread.id },
							true,
						))
					)
						return { created: false as const, reason: "CUSTOMER_RECYCLED" };
					const company = await tx.company.findFirst({
						where: {
							AND: [
								{ id: companyId, poolState: "PRIVATE" },
								authorization.scope,
							],
						},
						select: { id: true },
					});
					if (!company)
						return {
							created: false as const,
							reason: "CUSTOMER_SCOPE_OR_TARGET_CHANGED",
						};
					const existing = await tx.customerMailReplyTask.findUnique({
						where: {
							ruleId_inboundSyncKey_executorId: {
								ruleId,
								inboundSyncKey: sourceSyncId,
								executorId,
							},
						},
						select: { id: true },
					});
					if (existing)
						return {
							created: false as const,
							reason: "EXISTING_RECEIPT",
							taskId: existing.id,
						};
					const task = await tx.customerMailReplyTask.create({
						data: {
							ruleId,
							ruleVersion: rule.version,
							sourceSyncId,
							inboundSyncKey: sourceSyncId,
							sourceMessageId: sync.messageId,
							sourceRfcMessageId: sync.message.rfcMessageId,
							sourceMailboxId: sync.mailboxAccountId,
							sourceMailboxOwnerId: sync.userId,
							companyId,
							executorId,
							receivedAt: timing.receivedAt,
							dueAt: timing.dueAt,
							reminderAt: timing.reminderAt,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: rule.configuredById,
							action: "customer_mail_reply_task.generate",
							targetId: task.id,
							after: {
								ruleId,
								ruleVersion: rule.version,
								companyId,
								executorId,
							},
						},
					});
					return { created: true as const, taskId: task.id };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			),
		);
	}
}
