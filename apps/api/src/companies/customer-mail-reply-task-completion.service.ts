import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { Injectable, Logger } from "@nestjs/common";
import { z } from "zod";
import { InjectDatabase } from "../database/database.constants";
import { customerFollowTaskTransaction } from "./customer-follow-task-transaction";
import { customerMailReplyTaskAuthorizedScope } from "./customer-mail-reply-task-scope";

const snapshotSchema = z.object({
	composeMode: z.literal("REPLY"),
	automaticReply: z.boolean().default(false),
	originMessageId: z.string().min(1),
	senderOwnerId: z.string().nullable().optional(),
	senderAccountId: z.string().nullable().optional(),
	to: z.array(z.object({ email: z.string().email() })),
});

@Injectable()
export class CustomerMailReplyTaskCompletionService {
	private readonly logger = new Logger(
		CustomerMailReplyTaskCompletionService.name,
	);
	constructor(@InjectDatabase() private readonly db: Db) {}
	async reconcilePage(afterId?: string, limit = 25) {
		if (
			!Number.isInteger(limit) ||
			limit < 1 ||
			limit > 100 ||
			(afterId !== undefined && (!afterId.trim() || afterId.length > 100))
		)
			throw new Error("Invalid reply recovery page");
		const tasks = await this.db.customerMailReplyTask.findMany({
			where: { status: "PENDING", ...(afterId ? { id: { gt: afterId } } : {}) },
			orderBy: { id: "asc" },
			take: limit,
			select: { id: true, executorId: true, sourceMessageId: true },
		});
		let completed = 0;
		for (const task of tasks) {
			try {
				let afterAttempt: string | undefined;
				while (true) {
					const attempts = await this.db.emailSendAttempt.findMany({
						where: {
							userId: task.executorId,
							outcome: { in: ["ACCEPTED", "PARTIAL"] },
							snapshot: {
								path: ["originMessageId"],
								equals: task.sourceMessageId,
							},
							...(afterAttempt ? { id: { gt: afterAttempt } } : {}),
						},
						orderBy: { id: "asc" },
						take: 50,
						select: { id: true },
					});
					let done = false;
					for (const attempt of attempts) {
						try {
							const result = await this.complete(attempt.id);
							completed += result.completed;
							if (result.completed) {
								done = true;
								break;
							}
						} catch {
							this.logger.warn({
								operation: "customer.mail_reply.recover_attempt",
								result: "deferred",
							});
						}
					}
					if (done || attempts.length < 50) break;
					afterAttempt = attempts.at(-1)?.id;
				}
			} catch {
				this.logger.warn({
					operation: "customer.mail_reply.recover_task",
					result: "deferred",
				});
			}
		}
		return {
			completed,
			nextCursor: tasks.length === limit ? tasks.at(-1)?.id : undefined,
		};
	}
	complete(attemptId: string) {
		return customerFollowTaskTransaction(() =>
			this.db.$transaction(
				async (tx) => {
					const attempt = await tx.emailSendAttempt.findUnique({
						where: { id: attemptId },
					});
					if (!attempt || !["ACCEPTED", "PARTIAL"].includes(attempt.outcome))
						return { completed: 0 };
					const snapshot = snapshotSchema.safeParse(attempt.snapshot);
					const completedAt = attempt.finishedAt ?? attempt.resolvedAt;
					if (!snapshot.success || snapshot.data.automaticReply || !completedAt)
						return { completed: 0 };
					const source = await tx.emailMessage.findUnique({
						where: { id: snapshot.data.originMessageId },
						select: {
							id: true,
							direction: true,
							deletedAt: true,
							fromEmail: true,
							replyTo: true,
							thread: { select: { companyId: true } },
						},
					});
					if (!source || source.deletedAt) return { completed: 0 };
					const replyTo = z
						.array(z.object({ email: z.string().email() }))
						.safeParse(source.replyTo);
					if (source.replyTo !== null && !replyTo.success)
						return { completed: 0 };
					const recipients =
						replyTo.success && replyTo.data.length
							? replyTo.data.map((value) => value.email.toLowerCase())
							: [source.fromEmail.toLowerCase()];
					const accepted = attempt.accepted.map((value) => value.toLowerCase());
					if (
						!snapshot.data.to.some(
							(value) =>
								recipients.includes(value.email.toLowerCase()) &&
								accepted.includes(value.email.toLowerCase()),
						)
					)
						return { completed: 0 };
					const tasks = await tx.customerMailReplyTask.findMany({
						where: {
							sourceMessageId: source.id,
							executorId: attempt.userId,
							status: "PENDING",
							receivedAt: { lte: completedAt },
						},
						include: { rule: true, sourceSync: true },
					});
					let completed = 0;
					for (const task of tasks) {
						if (
							!task.sourceSync ||
							(task.sourceSync.direction ?? source.direction) !== "INBOUND" ||
							!task.rule.enabled ||
							task.rule.deletedAt ||
							source.thread.companyId !== task.companyId ||
							(snapshot.data.senderAccountId ?? null) !==
								task.sourceMailboxId ||
							(snapshot.data.senderOwnerId ?? attempt.userId) !==
								task.sourceMailboxOwnerId
						)
							continue;
						const authorization = await customerMailReplyTaskAuthorizedScope(
							tx as Db,
							task.rule,
							task.executorId,
							{
								messageId: source.id,
								mailboxAccountId: task.sourceMailboxId,
								ownerId: task.sourceMailboxOwnerId,
							},
						);
						if (
							!authorization.allowed ||
							!(await customerTaskIsActive(
								tx,
								{ companyId: task.companyId },
								true,
							))
						)
							continue;
						if (
							!(await tx.company.count({
								where: {
									AND: [
										{ id: task.companyId, poolState: "PRIVATE" },
										authorization.scope,
									],
								},
							}))
						)
							continue;
						const changed = await tx.customerMailReplyTask.updateMany({
							where: { id: task.id, status: "PENDING", version: task.version },
							data: {
								status: "COMPLETED",
								completedAt,
								completionAttemptId: attempt.id,
								version: { increment: 1 },
							},
						});
						if (changed.count) {
							completed += changed.count;
							await tx.accessAudit.create({
								data: {
									actorId: attempt.userId,
									action: "customer_mail_reply_task.complete",
									targetId: task.id,
									after: { attemptId: attempt.id },
								},
							});
						}
					}
					return { completed };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			),
		);
	}
}
