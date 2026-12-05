import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerScheduleDueReminders } from "./customer-schedule-due-reminders";
import { customerScheduleRecurrence } from "./customer-schedule-recurrence.contracts";
import { customerScheduleReminders } from "./customer-schedule-reminders.contracts";

@Injectable()
export class CustomerScheduleReminderGenerationService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	async generate(scheduleId: string, now: Date) {
		if (!scheduleId.trim() || !Number.isFinite(now.getTime()))
			throw new BadRequestException("日程或检查时间无效");
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				return await this.db.$transaction(
					async (tx) => {
						const schedule = await tx.customerSchedule.findUnique({
							where: { id: scheduleId },
							include: {
								company: { select: { poolState: true } },
								participants: { select: { userId: true } },
							},
						});
						if (
							!schedule ||
							schedule.completedAt ||
							schedule.canceledAt ||
							(schedule.companyId !== null &&
								schedule.company?.poolState !== "PRIVATE")
						)
							return { created: 0, checkedAt: null };
						if (
							!(await customerTaskIsActive(
								tx,
								{ companyId: schedule.companyId },
								true,
							))
						)
							return { created: 0, checkedAt: null };
						const reminders = customerScheduleReminders.parse(
							schedule.reminders ?? [],
						);
						if (!reminders.length) return { created: 0, checkedAt: null };
						const from = schedule.remindersCheckedAt ?? schedule.updatedAt;
						if (from >= now) return { created: 0, checkedAt: from };
						const to = new Date(
							Math.min(now.getTime(), from.getTime() + 86400000),
						);
						const due = customerScheduleDueReminders(
							{
								...schedule,
								reminders,
								recurrence:
									schedule.recurrence === null
										? null
										: customerScheduleRecurrence.parse(schedule.recurrence),
							},
							from,
							to,
						);
						const access = new AccessService(tx as Db);
						const recipients: string[] = [];
						if (due.length) {
							for (const participant of schedule.participants) {
								try {
									await requireWorkspaceRole(tx as Db, participant.userId);
									await access.assert(participant.userId, "company", "read");
									if (
										schedule.companyId === null ||
										(await tx.company.findFirst({
											where: {
												id: schedule.companyId,
												poolState: "PRIVATE",
												AND: [
													await access.scope(
														participant.userId,
														"company",
														"read",
													),
												],
											},
											select: { id: true },
										}))
									)
										recipients.push(participant.userId);
								} catch (error) {
									if (
										!(
											error instanceof ForbiddenException ||
											error instanceof NotFoundException
										)
									)
										throw error;
								}
							}
						}
						const notices = due.flatMap((row) =>
							recipients.map((recipientId) => ({
								...row,
								scheduleId,
								scheduleVersion: schedule.version,
								recipientId,
							})),
						);
						const created = notices.length
							? (
									await tx.customerScheduleReminderNotice.createMany({
										data: notices,
										skipDuplicates: true,
									})
								).count
							: 0;
						const advanced = await tx.customerSchedule.updateMany({
							where: {
								id: scheduleId,
								version: schedule.version,
								canceledAt: null,
								remindersCheckedAt: schedule.remindersCheckedAt,
							},
							data: { remindersCheckedAt: to, updatedAt: schedule.updatedAt },
						});
						if (advanced.count !== 1)
							throw new ConflictException("日程提醒扫描已变化");
						if (created)
							await tx.accessAudit.create({
								data: {
									actorId: schedule.createdById,
									action: "customer_schedule.reminders_generated",
									targetId: scheduleId,
									after: {
										scheduleVersion: schedule.version,
										from: from.toISOString(),
										to: to.toISOString(),
										created,
									},
								},
							});
						return { created, checkedAt: to };
					},
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				);
			} catch (error) {
				if (
					error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2034" &&
					attempt < 2
				)
					continue;
				throw error;
			}
		}
		throw new ConflictException("日程提醒扫描需要重试");
	}
}
