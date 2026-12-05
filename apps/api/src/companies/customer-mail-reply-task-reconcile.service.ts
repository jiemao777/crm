import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { Injectable, Logger } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { customerFollowTaskTransaction } from "./customer-follow-task-transaction";
import { customerMailReplyTaskAuthorizedScope } from "./customer-mail-reply-task-scope";

@Injectable()
export class CustomerMailReplyTaskReconcileService {
	private readonly logger = new Logger(
		CustomerMailReplyTaskReconcileService.name,
	);
	constructor(@InjectDatabase() private readonly db: Db) {}
	async reconcilePage(afterId?: string) {
		const rows = await this.db.customerMailReplyTask.findMany({
			where: { status: "PENDING", ...(afterId ? { id: { gt: afterId } } : {}) },
			orderBy: { id: "asc" },
			take: 25,
			select: { id: true },
		});
		let canceled = 0;
		for (const row of rows) {
			try {
				if ((await this.reconcile(row.id)).canceled) canceled++;
			} catch {
				this.logger.warn({
					operation: "customer.mail_reply.reconcile",
					result: "deferred",
				});
			}
		}
		return {
			canceled,
			nextCursor: rows.length === 25 ? rows.at(-1)?.id : undefined,
		};
	}
	reconcile(taskId: string) {
		return customerFollowTaskTransaction(() =>
			this.db.$transaction(
				async (tx) => {
					const task = await tx.customerMailReplyTask.findUnique({
						where: { id: taskId },
						include: {
							rule: true,
							sourceSync: {
								include: {
									message: {
										select: {
											direction: true,
											deletedAt: true,
											thread: { select: { companyId: true } },
										},
									},
								},
							},
						},
					});
					if (task?.status !== "PENDING") return { canceled: false };
					let reason: string | null = null;
					if (!task.rule.enabled || task.rule.deletedAt)
						reason = "RULE_UNAVAILABLE";
					else if (
						!task.sourceSync ||
						task.sourceSync.messageId !== task.sourceMessageId ||
						task.sourceSync.mailboxAccountId !== task.sourceMailboxId ||
						task.sourceSync.userId !== task.sourceMailboxOwnerId ||
						(task.sourceSync.direction ?? task.sourceSync.message.direction) !==
							"INBOUND" ||
						task.sourceSync.message.deletedAt
					)
						reason = "SOURCE_UNAVAILABLE";
					else if (task.sourceSync.message.thread.companyId !== task.companyId)
						reason = "CUSTOMER_LINK_CHANGED";
					else {
						const authorization = await customerMailReplyTaskAuthorizedScope(
							tx as Db,
							task.rule,
							task.executorId,
							{
								messageId: task.sourceMessageId,
								mailboxAccountId: task.sourceMailboxId,
								ownerId: task.sourceMailboxOwnerId,
							},
						);
						if (!authorization.allowed) reason = authorization.reason;
						else if (
							!(await customerTaskIsActive(
								tx,
								{ companyId: task.companyId },
								true,
							))
						)
							reason = "CUSTOMER_RECYCLED";
						else if (
							!(await tx.company.count({
								where: {
									AND: [
										{ id: task.companyId, poolState: "PRIVATE" },
										authorization.scope,
									],
								},
							}))
						)
							reason = "CUSTOMER_SCOPE_OR_TARGET_CHANGED";
					}
					if (!reason) return { canceled: false };
					const changed = await tx.customerMailReplyTask.updateMany({
						where: { id: task.id, version: task.version, status: "PENDING" },
						data: { status: "CANCELED", version: { increment: 1 } },
					});
					if (changed.count)
						await tx.accessAudit.create({
							data: {
								actorId: task.rule.configuredById,
								action: "customer_mail_reply_task.cancel",
								targetId: task.id,
								after: { reason, automatic: true },
							},
						});
					return { canceled: changed.count === 1, reason };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			),
		);
	}
}
