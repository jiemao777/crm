import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerFollowTaskListInput } from "./customer-follow-task.contracts";
import { customerMailReplyTaskAuthorizedScope } from "./customer-mail-reply-task-scope";
import { customerTaskFollowUpSummary } from "./customer-task-follow-up-summary";

@Injectable()
export class CustomerMailReplyTasksService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	async reminders(userId: string, now: Date) {
		const result = await this.query(
			userId,
			{ status: "PENDING", page: 1, pageSize: 6 },
			now,
		);
		return { ...result, checkedAt: now };
	}
	list(userId: string, raw: z.input<typeof customerFollowTaskListInput>) {
		return this.query(userId, raw);
	}
	private query(
		userId: string,
		raw: z.input<typeof customerFollowTaskListInput>,
		reminderAt?: Date,
	) {
		const input = customerFollowTaskListInput.parse(raw);
		const inherited = currentAccess()?.scopes.Company;
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				await new AccessService(tx as Db).assert(userId, "company", "read");
				const executor = await tx.user.findUniqueOrThrow({
					where: { id: userId },
					select: { id: true, name: true },
				});
				const rows: Array<{
					id: string;
					status: "PENDING" | "COMPLETED" | "CANCELED";
					version: number;
					createdAt: Date;
					receivedAt: Date;
					dueAt: Date;
					reminderAt: Date;
					completedAt: Date | null;
					sourceMessageId: string;
					sourceThreadId: string;
					company: { id: string; name: string; lastActivityAt: Date | null };
					rule: { id: string; name: string };
				}> = [];
				let cursor: { id: string; dueAt: Date } | undefined;
				let total = 0;
				const start = (input.page - 1) * input.pageSize;
				for (;;) {
					const candidates = await tx.customerMailReplyTask.findMany({
						where: {
							executorId: userId,
							...(reminderAt ? { reminderAt: { lte: reminderAt } } : {}),
							...(input.status ? { status: input.status } : {}),
							...(cursor
								? {
										OR: [
											{ dueAt: { gt: cursor.dueAt } },
											{ dueAt: cursor.dueAt, id: { gt: cursor.id } },
										],
									}
								: {}),
						},
						orderBy: [{ dueAt: "asc" }, { id: "asc" }],
						take: 100,
						include: {
							rule: true,
							sourceSync: {
								include: {
									message: {
										select: {
											deletedAt: true,
											direction: true,
											thread: { select: { id: true, companyId: true } },
										},
									},
								},
							},
						},
					});
					for (const task of candidates) {
						const source = task.sourceSync;
						if (
							!source ||
							source.message.deletedAt ||
							(source.direction ?? source.message.direction) !== "INBOUND" ||
							source.message.thread.companyId !== task.companyId ||
							source.messageId !== task.sourceMessageId ||
							source.mailboxAccountId !== task.sourceMailboxId ||
							source.userId !== task.sourceMailboxOwnerId
						)
							continue;
						const authorization = await customerMailReplyTaskAuthorizedScope(
							tx as Db,
							task.rule,
							userId,
							{
								messageId: task.sourceMessageId,
								mailboxAccountId: task.sourceMailboxId,
								ownerId: task.sourceMailboxOwnerId,
							},
						);
						if (!authorization.allowed) continue;
						if (
							!(await customerTaskIsActive(
								tx,
								{ companyId: task.companyId },
								true,
							))
						)
							continue;
						const company = await tx.company.findFirst({
							where: {
								AND: [
									{ id: task.companyId },
									authorization.scope,
									...(inherited ? [inherited] : []),
								],
							},
							select: { id: true, name: true, lastActivityAt: true },
						});
						if (
							!company ||
							(input.q &&
								!`${company.name}\n${task.rule.name}`
									.toLocaleLowerCase()
									.includes(input.q.toLocaleLowerCase()))
						)
							continue;
						if (total >= start && rows.length < input.pageSize)
							rows.push({
								id: task.id,
								status: task.status,
								version: task.version,
								createdAt: task.createdAt,
								receivedAt: task.receivedAt,
								dueAt: task.dueAt,
								reminderAt: task.reminderAt,
								completedAt: task.completedAt,
								sourceMessageId: task.sourceMessageId,
								sourceThreadId: source.message.thread.id,
								company,
								rule: { id: task.rule.id, name: task.rule.name },
							});
						total++;
					}
					if (candidates.length < 100) break;
					const last = candidates.at(-1);
					if (!last) break;
					cursor = { id: last.id, dueAt: last.dueAt };
				}
				const scope = await new AccessService(tx as Db).scope(
					userId,
					"company",
					"read",
				);
				const followUp = await customerTaskFollowUpSummary(
					tx,
					userId,
					rows.map((row) => row.company.id),
					{ AND: [scope, ...(inherited ? [inherited] : [])] },
					new Date(),
				);
				return {
					rows: rows.map((row) => ({
						...row,
						latestFollowUp: followUp.facts.get(row.company.id) ?? null,
					})),
					total,
					executor,
					followUpStatus: followUp.status,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
