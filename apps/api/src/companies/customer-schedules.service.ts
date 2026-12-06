import { createHash } from "node:crypto";
import { WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { sharedCustomerResource } from "@crm/db/customer-resource-access";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerScheduleActionScope } from "./customer-schedule-action-scope";
import { validateCustomerScheduleAttachments } from "./customer-schedule-attachments";
import { customerScheduleExclusions } from "./customer-schedule-exclusions.contracts";
import { customerScheduleOccurrence } from "./customer-schedule-occurrence";
import {
	customerScheduleOccurrencePage,
	nextCustomerScheduleOccurrence,
} from "./customer-schedule-occurrence-page";
import {
	customerScheduleRecurrence,
	customerScheduleRecurrenceTiming,
} from "./customer-schedule-recurrence.contracts";
import {
	customerScheduleReminders,
	customerScheduleReminderTiming,
} from "./customer-schedule-reminders.contracts";
import {
	customerScheduleCancelInput,
	customerScheduleCompleteInput,
	customerScheduleCreateInput,
	customerScheduleDetailInput,
	customerScheduleHistoryInput,
	customerScheduleOccurrencesInput,
	customerScheduleParticipantsInput,
	customerSchedulesInput,
	customerScheduleUpdateInput,
} from "./customer-schedules.contracts";

@Injectable()
export class CustomerSchedulesService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	private async requireReadableCustomer(
		tx: Prisma.TransactionClient,
		companyId: string,
	) {
		if (!(await customerTaskIsActive(tx, { companyId })))
			throw new NotFoundException("客户不存在或已进入回收箱");
	}
	private async requireActiveCustomer(
		tx: Prisma.TransactionClient,
		companyId: string,
	) {
		if (!(await customerTaskIsActive(tx, { companyId }, true)))
			throw new ConflictException("客户已进入回收箱，请恢复后再修改日程");
	}
	async history(
		userId: string,
		raw: z.input<typeof customerScheduleHistoryInput>,
	) {
		const input = customerScheduleHistoryInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				await this.requireReadableCustomer(tx, input.companyId);
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						AND: [await access.scope(userId, "company", "read")],
					},
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const where: Prisma.CustomerScheduleWhereInput = {
					companyId: company.id,
					...(input.status === "COMPLETED"
						? { completedAt: { not: null } }
						: {}),
					...(input.status === "CANCELED" ? { canceledAt: { not: null } } : {}),
					OR: [
						{ createdById: userId },
						{ participants: { some: { userId } } },
						{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
					],
				};
				const anchor = input.cursor
					? await tx.customerSchedule.findFirst({
							where: { AND: [where, { id: input.cursor }] },
							select: { id: true, createdAt: true },
						})
					: null;
				if (input.cursor && !anchor)
					throw new NotFoundException("日程分页位置已失效，请重新读取");
				const rows = await tx.customerSchedule.findMany({
					where: anchor
						? {
								AND: [
									where,
									{
										OR: [
											{ createdAt: { lt: anchor.createdAt } },
											{ createdAt: anchor.createdAt, id: { lt: anchor.id } },
										],
									},
								],
							}
						: where,
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
					take: input.pageSize + 1,
					select: {
						id: true,
						title: true,
						startsAt: true,
						endsAt: true,
						isAllDay: true,
						completedAt: true,
						canceledAt: true,
						version: true,
					},
				});
				const page = rows.slice(0, input.pageSize);
				return {
					total: await tx.customerSchedule.count({ where }),
					nextCursor:
						rows.length > input.pageSize ? (page.at(-1)?.id ?? null) : null,
					rows: page.map((row) => ({
						...row,
						startsAt: row.startsAt.toISOString(),
						endsAt: row.endsAt.toISOString(),
						completedAt: row.completedAt?.toISOString() ?? null,
						canceledAt: row.canceledAt?.toISOString() ?? null,
					})),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}
	async complete(
		userId: string,
		raw: z.infer<typeof customerScheduleCompleteInput>,
	) {
		const input = customerScheduleCompleteInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "followup", "update");
				await this.requireActiveCustomer(tx, input.companyId);
				await access.assert(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						AND: [await access.scope(userId, "company", "read")],
					},
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const schedule = await tx.customerSchedule.findFirst({
					where: {
						id: input.scheduleId,
						companyId: company.id,
						AND: [
							await customerScheduleActionScope(tx as Db, userId, "update"),
						],
						OR: [
							{ createdById: userId },
							{ participants: { some: { userId } } },
							{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
						],
					},
					select: {
						id: true,
						version: true,
						canceledAt: true,
						completedAt: true,
					},
				});
				if (!schedule) throw new NotFoundException("日程不存在或没有编辑权限");
				if (schedule.canceledAt)
					throw new ConflictException("已取消日程不能完成");
				if (schedule.completedAt) {
					if (
						schedule.version !== input.version &&
						schedule.version !== input.version + 1
					)
						throw new ConflictException("日程已变化，请重新读取");
					return {
						id: schedule.id,
						version: schedule.version,
						completedAt: schedule.completedAt.toISOString(),
					};
				}
				const completedAt = new Date();
				const changed = await tx.customerSchedule.updateMany({
					where: {
						id: schedule.id,
						version: input.version,
						canceledAt: null,
						completedAt: null,
					},
					data: { completedAt, version: { increment: 1 } },
				});
				if (changed.count !== 1)
					throw new ConflictException("日程已变化，请重新读取");
				await tx.customerScheduleReminderNotice.updateMany({
					where: { scheduleId: schedule.id, canceledAt: null },
					data: { canceledAt: completedAt },
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						targetId: schedule.id,
						action: "customer_schedule.complete",
						before: { version: input.version },
						after: {
							companyId: company.id,
							version: input.version + 1,
							completedAt: completedAt.toISOString(),
						},
					},
				});
				return {
					id: schedule.id,
					version: input.version + 1,
					completedAt: completedAt.toISOString(),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async occurrences(
		userId: string,
		raw: z.input<typeof customerScheduleOccurrencesInput>,
	) {
		const input = customerScheduleOccurrencesInput.parse(raw);
		const detail = await this.detail(userId, {
			companyId: input.companyId,
			scheduleId: input.scheduleId,
		});
		if (
			input.expectedVersion !== null &&
			input.expectedVersion !== detail.version
		)
			throw new ConflictException("日程已变更，请重新读取周期实例");
		const from = new Date(input.from);
		const to = new Date(input.to);
		const schedule = {
			...detail,
			startsAt: new Date(detail.startsAt),
			endsAt: new Date(detail.endsAt),
		};
		const page =
			detail.canceledAt || detail.completedAt
				? { items: [], nextCursor: null }
				: detail.recurrence
					? customerScheduleOccurrencePage(
							{ ...schedule, recurrence: detail.recurrence },
							{
								from,
								to,
								limit: input.pageSize,
								cursor: input.cursor,
								includeOngoing: true,
							},
						)
					: {
							items:
								input.cursor === null &&
								schedule.startsAt < to &&
								schedule.endsAt > from
									? [
											{
												index: 0,
												startsAt: schedule.startsAt,
												endsAt: schedule.endsAt,
											},
										]
									: [],
							nextCursor: null,
						};
		return {
			version: detail.version,
			timezone: detail.timezone,
			isAllDay: detail.isAllDay,
			items: page.items.map((row) => ({
				index: row.index,
				startsAt: row.startsAt.toISOString(),
				endsAt: row.endsAt.toISOString(),
			})),
			nextCursor: page.nextCursor,
		};
	}

	async update(
		userId: string,
		raw: z.infer<typeof customerScheduleUpdateInput>,
	) {
		const input = customerScheduleUpdateInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "followup", "update");
				await this.requireActiveCustomer(tx, input.companyId);
				await access.assert(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						AND: [await access.scope(userId, "company", "read")],
					},
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const schedule = await tx.customerSchedule.findFirst({
					where: {
						id: input.scheduleId,
						companyId: company.id,
						AND: [
							await customerScheduleActionScope(tx as Db, userId, "update"),
						],
						OR: [
							{ createdById: userId },
							{ participants: { some: { userId } } },
							{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
						],
					},
					include: {
						participants: { select: { userId: true } },
						attachments: { select: { documentId: true } },
					},
				});
				if (!schedule) throw new NotFoundException("日程不存在或没有编辑权限");
				if (schedule.canceledAt)
					throw new ConflictException("已取消日程不能编辑");
				if (schedule.completedAt)
					throw new ConflictException("已完成日程不能编辑");
				const recurrenceTiming = customerScheduleRecurrenceTiming.safeParse({
					recurrence:
						input.occurrenceIndex !== undefined
							? null
							: input.recurrence === undefined
								? schedule.recurrence
								: input.recurrence,
					startsAt: input.startsAt,
					isAllDay: input.isAllDay,
					timezone: input.timezone,
				});
				if (!recurrenceTiming.success)
					throw new BadRequestException(
						"开始日期与已有周期结束日期冲突，或周期规则无效",
					);
				const reminderTiming = customerScheduleReminderTiming.safeParse({
					reminders:
						input.reminders === undefined
							? (schedule.reminders ?? [])
							: input.reminders,
					isAllDay: input.isAllDay,
				});
				if (!reminderTiming.success)
					throw new BadRequestException(
						"提醒规则与日程时间类型不一致，或提醒规则无效",
					);
				const participantIds = [...input.participantIds].sort();
				const existingParticipants = schedule.participants
					.map((row) => row.userId)
					.sort();
				if (
					JSON.stringify(participantIds) !==
						JSON.stringify(existingParticipants) &&
					[...participantIds, ...existingParticipants].some(
						(id) => id !== userId,
					)
				)
					await access.assert(userId, "followup", "assign");
				for (const participant of participantIds) {
					await requireWorkspaceRole(tx as Db, participant);
					await access.assert(participant, "company", "read");
					if (
						!(await tx.company.findFirst({
							where: {
								id: company.id,
								poolState: "PRIVATE",
								AND: [await access.scope(participant, "company", "read")],
							},
							select: { id: true },
						}))
					)
						throw new NotFoundException("参与人没有客户读取权限");
				}
				const existingDocumentIds = schedule.attachments
					.map((row) => row.documentId)
					.sort();
				const documentIds =
					input.documentIds === undefined
						? existingDocumentIds
						: [...input.documentIds].sort();
				if (input.documentIds !== undefined)
					await validateCustomerScheduleAttachments(
						tx as Db,
						company.id,
						documentIds,
					);
				if (
					input.occurrenceIndex !== undefined &&
					input.requestId !== undefined
				) {
					await validateCustomerScheduleAttachments(
						tx as Db,
						company.id,
						documentIds,
					);
					const inputHash = createHash("sha256")
						.update(
							JSON.stringify({ userId, ...input, participantIds, documentIds }),
						)
						.digest("hex");
					const previous = await tx.customerScheduleOccurrenceEdit.findUnique({
						where: { requestId: input.requestId },
						include: { replacement: true },
					});
					if (previous) {
						if (
							previous.editedById !== userId ||
							previous.parentScheduleId !== schedule.id ||
							previous.inputHash !== inputHash ||
							previous.parentVersion !== input.version ||
							schedule.version !== previous.parentVersion + 1 ||
							previous.replacement.version !== 1 ||
							previous.replacement.canceledAt ||
							previous.replacement.completedAt
						)
							throw new ConflictException(
								"本次日程修改请求与原结果不一致，请重新读取",
							);
						return {
							id: previous.replacement.id,
							version: previous.replacement.version,
						};
					}
					if (schedule.version !== input.version)
						throw new ConflictException("日程已变化，请重新读取");
					if (schedule.recurrence === null)
						throw new BadRequestException("只有重复日程可以修改单次实例");
					const exclusions = customerScheduleExclusions.parse(
						schedule.excludedOccurrences,
					);
					if (exclusions.includes(input.occurrenceIndex))
						throw new ConflictException("本次日程已取消或修改，请重新读取");
					let occurrence: ReturnType<typeof customerScheduleOccurrence>;
					try {
						occurrence = customerScheduleOccurrence(
							{
								...schedule,
								recurrence: customerScheduleRecurrence.parse(
									schedule.recurrence,
								),
								excludedOccurrences: [],
							},
							input.occurrenceIndex,
						);
					} catch {
						throw new BadRequestException("周期实例无效");
					}
					if (!occurrence) throw new BadRequestException("周期实例不存在");
					const excludedOccurrences = customerScheduleExclusions.parse(
						[...exclusions, input.occurrenceIndex].sort((a, b) => a - b),
					);
					const changed = await tx.customerSchedule.updateMany({
						where: {
							id: schedule.id,
							version: input.version,
							canceledAt: null,
							completedAt: null,
						},
						data: {
							excludedOccurrences,
							remindersCheckedAt: null,
							version: { increment: 1 },
						},
					});
					if (changed.count !== 1)
						throw new ConflictException("日程已变化，请重新读取");
					const replacement = await tx.customerSchedule.create({
						data: {
							companyId: company.id,
							createdById: schedule.createdById,
							requestId: input.requestId,
							inputHash,
							title: input.title,
							description: input.description,
							startsAt: new Date(input.startsAt),
							endsAt: new Date(input.endsAt),
							isAllDay: input.isAllDay,
							timezone: input.timezone,
							recurrence: Prisma.DbNull,
							reminders: reminderTiming.data.reminders.length
								? reminderTiming.data.reminders
								: Prisma.DbNull,
							participants: {
								create: participantIds.map((id) => ({ userId: id })),
							},
						},
						select: { id: true, version: true },
					});
					if (documentIds.length)
						await tx.customerScheduleAttachment.createMany({
							data: documentIds.map((documentId) => ({
								scheduleId: replacement.id,
								companyId: company.id,
								documentId,
							})),
						});
					await tx.customerScheduleOccurrenceEdit.create({
						data: {
							companyId: company.id,
							parentScheduleId: schedule.id,
							occurrenceIndex: BigInt(input.occurrenceIndex),
							replacementScheduleId: replacement.id,
							requestId: input.requestId,
							inputHash,
							editedById: userId,
							originalStartsAt: occurrence.startsAt,
							originalEndsAt: occurrence.endsAt,
							parentVersion: schedule.version,
						},
					});
					await tx.customerScheduleReminderNotice.updateMany({
						where: {
							scheduleId: schedule.id,
							canceledAt: null,
							scheduleVersion: { lte: schedule.version },
						},
						data: { canceledAt: new Date() },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer_schedule.update_occurrence",
							targetId: schedule.id,
							before: {
								version: schedule.version,
								occurrenceIndex: input.occurrenceIndex,
								startsAt: occurrence.startsAt.toISOString(),
								endsAt: occurrence.endsAt.toISOString(),
							},
							after: {
								companyId: company.id,
								version: schedule.version + 1,
								replacementScheduleId: replacement.id,
								occurrenceIndex: input.occurrenceIndex,
								requestId: input.requestId,
								title: input.title,
								startsAt: input.startsAt,
								endsAt: input.endsAt,
								participantIds,
								documentIds,
							},
						},
					});
					return replacement;
				}
				const unchanged =
					JSON.stringify(existingDocumentIds) === JSON.stringify(documentIds) &&
					schedule.title === input.title &&
					schedule.description === input.description &&
					schedule.startsAt.getTime() === new Date(input.startsAt).getTime() &&
					schedule.endsAt.getTime() === new Date(input.endsAt).getTime() &&
					schedule.isAllDay === input.isAllDay &&
					schedule.timezone === input.timezone &&
					JSON.stringify(
						customerScheduleReminders.parse(schedule.reminders ?? []),
					) === JSON.stringify(reminderTiming.data.reminders) &&
					JSON.stringify(
						schedule.recurrence === null
							? null
							: customerScheduleRecurrence.parse(schedule.recurrence),
					) === JSON.stringify(recurrenceTiming.data.recurrence) &&
					JSON.stringify(existingParticipants) ===
						JSON.stringify(participantIds);
				if (schedule.version !== input.version) {
					if (schedule.version === input.version + 1 && unchanged)
						return { id: schedule.id, version: schedule.version };
					throw new ConflictException("日程已变化，请重新读取");
				}
				if (unchanged) return { id: schedule.id, version: schedule.version };
				const changed = await tx.customerSchedule.updateMany({
					where: { id: schedule.id, version: input.version, canceledAt: null },
					data: {
						title: input.title,
						description: input.description,
						startsAt: new Date(input.startsAt),
						endsAt: new Date(input.endsAt),
						isAllDay: input.isAllDay,
						timezone: input.timezone,
						recurrence: recurrenceTiming.data.recurrence ?? Prisma.DbNull,
						reminders: reminderTiming.data.reminders.length
							? reminderTiming.data.reminders
							: Prisma.DbNull,
						version: { increment: 1 },
						remindersCheckedAt: null,
					},
				});
				if (changed.count !== 1)
					throw new ConflictException("日程已变化，请重新读取");
				await tx.customerScheduleReminderNotice.updateMany({
					where: { scheduleId: schedule.id, canceledAt: null },
					data: { canceledAt: new Date() },
				});
				await tx.customerScheduleParticipant.deleteMany({
					where: { scheduleId: schedule.id },
				});
				await tx.customerScheduleAttachment.deleteMany({
					where: { scheduleId: schedule.id },
				});
				if (documentIds.length)
					await tx.customerScheduleAttachment.createMany({
						data: documentIds.map((documentId) => ({
							scheduleId: schedule.id,
							companyId: company.id,
							documentId,
						})),
					});
				await tx.customerScheduleParticipant.createMany({
					data: participantIds.map((id) => ({
						scheduleId: schedule.id,
						userId: id,
					})),
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer_schedule.update",
						targetId: schedule.id,
						before: {
							version: schedule.version,
							participantIds: existingParticipants,
							recurrence: schedule.recurrence,
							reminders: schedule.reminders,
							documentIds: existingDocumentIds,
						},
						after: {
							companyId: company.id,
							version: schedule.version + 1,
							participantIds,
							recurrence: recurrenceTiming.data.recurrence,
							reminders: reminderTiming.data.reminders,
							documentIds,
							startsAt: new Date(input.startsAt).toISOString(),
							endsAt: new Date(input.endsAt).toISOString(),
							isAllDay: input.isAllDay,
							timezone: input.timezone,
						},
					},
				});
				return { id: schedule.id, version: schedule.version + 1 };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async cancel(
		userId: string,
		raw: z.infer<typeof customerScheduleCancelInput>,
	) {
		const input = customerScheduleCancelInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "followup", "delete");
				await this.requireActiveCustomer(tx, input.companyId);
				await access.assert(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						AND: [await access.scope(userId, "company", "read")],
					},
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const schedule = await tx.customerSchedule.findFirst({
					where: {
						id: input.scheduleId,
						companyId: company.id,
						AND: [
							await customerScheduleActionScope(tx as Db, userId, "delete"),
						],
						OR: [
							{ createdById: userId },
							{ participants: { some: { userId } } },
							{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
						],
					},
					select: {
						id: true,
						version: true,
						canceledAt: true,
						recurrence: true,
						excludedOccurrences: true,
						reminders: true,
						completedAt: true,
						startsAt: true,
						endsAt: true,
						isAllDay: true,
						timezone: true,
					},
				});
				if (!schedule) throw new NotFoundException("日程不存在或没有取消权限");
				if (schedule.completedAt)
					throw new ConflictException("已完成日程不能取消");
				if (input.occurrenceIndex !== undefined) {
					if (schedule.canceledAt || schedule.recurrence === null)
						throw new ConflictException("需要未取消的周期日程");
					const exclusions = customerScheduleExclusions.parse(
						schedule.excludedOccurrences,
					);
					if (exclusions.includes(input.occurrenceIndex)) {
						if (
							schedule.version === input.version ||
							schedule.version === input.version + 1
						)
							return {
								id: schedule.id,
								version: schedule.version,
								canceledAt: null,
							};
						throw new ConflictException("日程已变化，请重新读取");
					}
					if (schedule.version !== input.version)
						throw new ConflictException("日程已变化，请重新读取");
					let occurrence: ReturnType<typeof customerScheduleOccurrence>;
					try {
						occurrence = customerScheduleOccurrence(
							{
								...schedule,
								recurrence: customerScheduleRecurrence.parse(
									schedule.recurrence,
								),
								excludedOccurrences: [],
							},
							input.occurrenceIndex,
						);
					} catch (error) {
						if (error instanceof RangeError)
							throw new BadRequestException("周期实例超出支持范围");
						throw error;
					}
					if (!occurrence) throw new BadRequestException("周期实例不存在");
					const excludedOccurrences = customerScheduleExclusions.parse(
						[...exclusions, input.occurrenceIndex].sort(
							(left, right) => left - right,
						),
					);
					const changed = await tx.customerSchedule.updateMany({
						where: {
							id: schedule.id,
							version: input.version,
							canceledAt: null,
						},
						data: { excludedOccurrences, version: { increment: 1 } },
					});
					if (changed.count !== 1)
						throw new ConflictException("日程已变化，请重新读取");
					const canceledAt = new Date();
					const preservedReminderTimes =
						input.occurrenceIndex === 0
							? customerScheduleReminders
									.parse(schedule.reminders ?? [])
									.flatMap((rule) =>
										rule.kind === "ABSOLUTE" ? [new Date(rule.at)] : [],
									)
							: [];
					await tx.customerScheduleReminderNotice.updateMany({
						where: {
							scheduleId: schedule.id,
							occurrenceStartsAt: occurrence.startsAt,
							...(preservedReminderTimes.length > 0
								? { reminderAt: { notIn: preservedReminderTimes } }
								: {}),
							canceledAt: null,
						},
						data: { canceledAt },
					});
					await tx.customerScheduleReminderNotice.updateMany({
						where: {
							scheduleId: schedule.id,
							scheduleVersion: input.version,
							canceledAt: null,
						},
						data: { scheduleVersion: input.version + 1 },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer_schedule.cancel_occurrence",
							targetId: schedule.id,
							before: { version: input.version },
							after: {
								companyId: company.id,
								version: input.version + 1,
								cancelScope: "OCCURRENCE",
								occurrenceIndex: input.occurrenceIndex,
								occurrenceStartsAt: occurrence.startsAt.toISOString(),
							},
						},
					});
					return {
						id: schedule.id,
						version: input.version + 1,
						canceledAt: null,
					};
				}
				if (schedule.canceledAt) {
					if (
						input.version === schedule.version ||
						input.version + 1 === schedule.version
					)
						return {
							id: schedule.id,
							version: schedule.version,
							canceledAt: schedule.canceledAt.toISOString(),
						};
					throw new ConflictException("日程已变化，请重新读取");
				}
				if (schedule.version !== input.version)
					throw new ConflictException("日程已变化，请重新读取");
				const canceledAt = new Date();
				const changed = await tx.customerSchedule.updateMany({
					where: { id: schedule.id, version: input.version, canceledAt: null },
					data: { canceledAt, version: { increment: 1 } },
				});
				if (changed.count !== 1)
					throw new ConflictException("日程已变化，请重新读取");
				await tx.customerScheduleReminderNotice.updateMany({
					where: { scheduleId: schedule.id, canceledAt: null },
					data: { canceledAt },
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer_schedule.cancel",
						targetId: schedule.id,
						before: {
							version: input.version,
							canceledAt: null,
							recurrence: schedule.recurrence,
						},
						after: {
							companyId: company.id,
							version: input.version + 1,
							canceledAt: canceledAt.toISOString(),
							cancelScope: schedule.recurrence === null ? "SINGLE" : "SERIES",
						},
					},
				});
				return {
					id: schedule.id,
					version: input.version + 1,
					canceledAt: canceledAt.toISOString(),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async detail(
		userId: string,
		raw: z.infer<typeof customerScheduleDetailInput>,
	) {
		const input = customerScheduleDetailInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				await this.requireReadableCustomer(tx, input.companyId);
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						AND: [await access.scope(userId, "company", "read")],
					},
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const schedule = await tx.customerSchedule.findFirst({
					where: {
						id: input.scheduleId,
						companyId: company.id,
						OR: [
							{ createdById: userId },
							{ participants: { some: { userId } } },
							{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
						],
					},
					select: {
						id: true,
						companyId: true,
						company: { select: { name: true } },
						title: true,
						description: true,
						startsAt: true,
						endsAt: true,
						isAllDay: true,
						timezone: true,
						recurrence: true,
						excludedOccurrences: true,
						reminders: true,
						attachments: {
							where: { document: { is: { status: "READY", deletedAt: null } } },
							orderBy: { documentId: "asc" },
							select: {
								document: {
									select: {
										id: true,
										name: true,
										contentType: true,
										byteSize: true,
										version: true,
									},
								},
							},
						},
						canceledAt: true,
						version: true,
						completedAt: true,
						participants: {
							select: { user: { select: { id: true, name: true } } },
							orderBy: { userId: "asc" },
						},
					},
				});
				if (!schedule) throw new NotFoundException("日程不存在或没有读取权限");
				const effective = await access.effective(userId);
				const canCancel =
					!schedule.canceledAt &&
					!schedule.completedAt &&
					(!effective.enabled ||
						grantScopes(effective.grants, "followup", "delete").length > 0) &&
					!!(await tx.customerSchedule.findFirst({
						where: {
							id: schedule.id,
							AND: [
								await customerScheduleActionScope(tx as Db, userId, "delete"),
							],
						},
						select: { id: true },
					}));
				const canEdit =
					!schedule.canceledAt &&
					!schedule.completedAt &&
					(!effective.enabled ||
						grantScopes(effective.grants, "followup", "update").length > 0) &&
					!!(await tx.customerSchedule.findFirst({
						where: {
							id: schedule.id,
							AND: [
								await customerScheduleActionScope(tx as Db, userId, "update"),
							],
						},
						select: { id: true },
					}));
				const recurrence =
					schedule.recurrence === null
						? null
						: customerScheduleRecurrence.parse(schedule.recurrence);
				const now = new Date();
				const nextOccurrence =
					schedule.canceledAt || schedule.completedAt
						? null
						: recurrence
							? nextCustomerScheduleOccurrence({ ...schedule, recurrence }, now)
							: schedule.endsAt > now
								? {
										index: 0,
										startsAt: schedule.startsAt,
										endsAt: schedule.endsAt,
									}
								: null;
				const { company: linkedCompany, ...scheduleFields } = schedule;
				const occurrenceEdit =
					await tx.customerScheduleOccurrenceEdit.findFirst({
						where: {
							replacementScheduleId: schedule.id,
							companyId: company.id,
							parent: {
								is: {
									OR: [
										{ createdById: userId },
										{ participants: { some: { userId } } },
										{
											company: {
												is: sharedCustomerResource(userId, "CALENDAR"),
											},
										},
									],
								},
							},
						},
						select: {
							parentScheduleId: true,
							occurrenceIndex: true,
							originalStartsAt: true,
							originalEndsAt: true,
							createdAt: true,
							parent: { select: { title: true } },
						},
					});
				return {
					...scheduleFields,
					...(occurrenceEdit
						? {
								occurrenceEdit: {
									parentScheduleId: occurrenceEdit.parentScheduleId,
									parentTitle: occurrenceEdit.parent.title,
									occurrenceIndex: Number(occurrenceEdit.occurrenceIndex),
									originalStartsAt:
										occurrenceEdit.originalStartsAt.toISOString(),
									originalEndsAt: occurrenceEdit.originalEndsAt.toISOString(),
									editedAt: occurrenceEdit.createdAt.toISOString(),
								},
							}
						: {}),
					excludedOccurrences: customerScheduleExclusions.parse(
						schedule.excludedOccurrences,
					),
					companyId: company.id,
					companyName: linkedCompany?.name ?? "",
					reminders: customerScheduleReminders.parse(schedule.reminders ?? []),
					attachments: schedule.attachments.map(({ document }) => ({
						...document,
						byteSize: document.byteSize.toString(),
					})),
					nextOccurrence: nextOccurrence
						? {
								index: nextOccurrence.index,
								startsAt: nextOccurrence.startsAt.toISOString(),
								endsAt: nextOccurrence.endsAt.toISOString(),
							}
						: null,
					recurrence:
						schedule.recurrence === null
							? null
							: customerScheduleRecurrence.parse(schedule.recurrence),
					canCancel,
					canEdit,
					canComplete: canEdit,
					completedAt: schedule.completedAt?.toISOString() ?? null,
					startsAt: schedule.startsAt.toISOString(),
					endsAt: schedule.endsAt.toISOString(),
					canceledAt: schedule.canceledAt?.toISOString() ?? null,
					participants: schedule.participants.map((row) => row.user),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async participantOptions(
		userId: string,
		raw: z.infer<typeof customerScheduleParticipantsInput>,
	) {
		const input = customerScheduleParticipantsInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "followup", "assign");
				const effective = await access.effective(userId);
				if (
					effective.enabled &&
					!grantScopes(effective.grants, "followup", "create").length &&
					!grantScopes(effective.grants, "followup", "update").length
				)
					throw new ForbiddenException("没有日程创建或编辑权限");
				await access.assert(userId, "company", "read");
				if (input.companyId) {
					await this.requireReadableCustomer(tx, input.companyId);
					const company = await tx.company.findFirst({
						where: {
							id: input.companyId,
							poolState: "PRIVATE",
							AND: [await access.scope(userId, "company", "read")],
						},
						select: { id: true },
					});
					if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				}
				const candidates = await tx.user.findMany({
					where: {
						disabledAt: null,
						members: { some: { organizationId: WORKSPACE_ID } },
						...(input.cursor ? { id: { gt: input.cursor } } : {}),
						...(input.search
							? { name: { contains: input.search, mode: "insensitive" } }
							: {}),
					},
					orderBy: { id: "asc" },
					take: 51,
					select: { id: true, name: true },
				});
				const rows: Array<{ id: string; name: string }> = [];
				for (const candidate of candidates.slice(0, 50)) {
					try {
						await requireWorkspaceRole(tx as Db, candidate.id);
						await access.assert(candidate.id, "company", "read");
					} catch (error) {
						if (error instanceof ForbiddenException) continue;
						throw error;
					}
					if (
						!input.companyId ||
						(await tx.company.findFirst({
							where: {
								id: input.companyId,
								poolState: "PRIVATE",
								AND: [await access.scope(candidate.id, "company", "read")],
							},
							select: { id: true },
						}))
					)
						rows.push(candidate);
				}
				return {
					rows,
					nextCursor:
						candidates.length > 50 ? (candidates[49]?.id ?? null) : null,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async create(
		userId: string,
		raw: z.infer<typeof customerScheduleCreateInput>,
	) {
		const parsed = customerScheduleCreateInput.parse(raw);
		const { requestId, ...input } = {
			...parsed,
			startsAt: new Date(parsed.startsAt).toISOString(),
			endsAt: new Date(parsed.endsAt).toISOString(),
			participantIds: [...parsed.participantIds].sort(),
		};
		const {
			recurrence: hashRecurrence,
			reminders: hashReminders,
			documentIds: hashDocumentIds,
			...legacyInput
		} = input;
		const inputHash = createHash("sha256")
			.update(
				JSON.stringify({
					...legacyInput,
					...(hashRecurrence ? { recurrence: hashRecurrence } : {}),
					...(hashReminders?.length ? { reminders: hashReminders } : {}),
					...(hashDocumentIds?.length
						? { documentIds: [...hashDocumentIds].sort() }
						: {}),
				}),
			)
			.digest("hex");
		for (let attempt = 0; attempt < 2; attempt++) {
			try {
				return await this.db.$transaction(
					async (tx) => {
						await requireWorkspaceRole(tx as Db, userId);
						const access = new AccessService(tx as Db);
						await access.assert(userId, "followup", "create");
						await access.assert(userId, "company", "read");
						if (input.companyId) {
							await this.requireActiveCustomer(tx, input.companyId);
							const company = await tx.company.findFirst({
								where: {
									id: input.companyId,
									poolState: "PRIVATE",
									AND: [await access.scope(userId, "company", "read")],
								},
								select: { id: true },
							});
							if (!company)
								throw new NotFoundException("客户不存在或没有读取权限");
						} else if (input.documentIds?.length)
							throw new BadRequestException("关联客户后才能添加客户附件");
						if (input.participantIds.some((id) => id !== userId))
							await access.assert(userId, "followup", "assign");
						for (const participant of input.participantIds) {
							await requireWorkspaceRole(tx as Db, participant);
							await access.assert(participant, "company", "read");
							if (
								input.companyId &&
								!(await tx.company.findFirst({
									where: {
										id: input.companyId,
										poolState: "PRIVATE",
										AND: [await access.scope(participant, "company", "read")],
									},
									select: { id: true },
								}))
							)
								throw new NotFoundException("参与人没有客户读取权限");
						}
						const existing = await tx.customerSchedule.findUnique({
							where: {
								createdById_requestId: { createdById: userId, requestId },
							},
						});
						if (existing) {
							if (existing.inputHash !== inputHash)
								throw new ConflictException("重复请求的日程内容不同");
							return { id: existing.id, version: existing.version };
						}
						if (input.companyId)
							await validateCustomerScheduleAttachments(
								tx as Db,
								input.companyId,
								input.documentIds ?? [],
							);
						const schedule = await tx.customerSchedule.create({
							data: {
								companyId: input.companyId,
								createdById: userId,
								requestId,
								inputHash,
								title: input.title,
								description: input.description,
								startsAt: new Date(input.startsAt),
								endsAt: new Date(input.endsAt),
								isAllDay: input.isAllDay,
								timezone: input.timezone,
								recurrence: input.recurrence ?? Prisma.DbNull,
								reminders: input.reminders?.length
									? input.reminders
									: Prisma.DbNull,
								participants: {
									create: input.participantIds.map((id) => ({ userId: id })),
								},
							},
							select: { id: true, version: true },
						});
						const { companyId } = input;
						if (companyId && input.documentIds?.length)
							await tx.customerScheduleAttachment.createMany({
								data: input.documentIds.map((documentId) => ({
									scheduleId: schedule.id,
									companyId,
									documentId,
								})),
							});
						await tx.accessAudit.create({
							data: {
								actorId: userId,
								action: "customer_schedule.create",
								targetId: schedule.id,
								after: {
									companyId: input.companyId,
									participantIds: input.participantIds,
									startsAt: input.startsAt,
									endsAt: input.endsAt,
									isAllDay: input.isAllDay,
									timezone: input.timezone,
									version: schedule.version,
									recurrence: input.recurrence ?? null,
									reminders: input.reminders ?? [],
									documentIds: [...(input.documentIds ?? [])].sort(),
								},
							},
						});
						return schedule;
					},
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				);
			} catch (error) {
				if (
					error instanceof Prisma.PrismaClientKnownRequestError &&
					["P2002", "P2034"].includes(error.code)
				) {
					if (attempt === 0) continue;
					throw new ConflictException("日程已变化，请重试");
				}
				throw error;
			}
		}
		throw new ConflictException("日程已变化，请重试");
	}

	async list(userId: string, raw: z.infer<typeof customerSchedulesInput>) {
		const input = customerSchedulesInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				await this.requireReadableCustomer(tx, input.companyId);
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						AND: [await access.scope(userId, "company", "read")],
					},
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const context = await access.requestContext(
					userId,
					"companies.schedules",
					false,
				);
				const visibility = (context?.scopes.CalendarEvent ?? {
					OR: [
						{ syncedByUserId: userId },
						{ syncs: { some: { userId } } },
						{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
					],
				}) as Prisma.CalendarEventWhereInput;
				const now = new Date();
				const where: Prisma.CalendarEventWhereInput = {
					companyId: company.id,
					status: { in: ["confirmed", "tentative"] },
					endsAt: { gt: now },
					AND: [visibility],
				};
				const nativeWhere: Prisma.CustomerScheduleWhereInput = {
					companyId: company.id,
					canceledAt: null,
					completedAt: null,
					AND: [
						{
							OR: [
								{ endsAt: { gt: now } },
								{ recurrence: { not: Prisma.DbNull } },
							],
						},
					],
					OR: [
						{ createdById: userId },
						{ participants: { some: { userId } } },
						{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
					],
				};
				const boundary = (source: "NATIVE" | "SYNCED") => {
					if (!input.cursor) return {};
					const date = new Date(input.cursor.startsAt);
					return {
						OR: [
							{ startsAt: { gt: date } },
							...(source >= input.cursor.source
								? [
										{
											startsAt: date,
											...(source === input.cursor.source
												? { id: { gt: input.cursor.id } }
												: {}),
										},
									]
								: []),
						],
					};
				};
				let total = await tx.calendarEvent.count({ where });
				const synced = await tx.calendarEvent.findMany({
					where: { AND: [where, boundary("SYNCED")] },
					orderBy: [{ startsAt: "asc" }, { id: "asc" }],
					take: input.pageSize + 1,
					select: {
						id: true,
						title: true,
						startsAt: true,
						endsAt: true,
						isAllDay: true,
						status: true,
					},
				});
				let native: Array<{
					id: string;
					title: string;
					startsAt: Date;
					endsAt: Date;
					isAllDay: boolean;
				}> = [];
				let scanCursor: string | undefined;
				for (;;) {
					const batch = await tx.customerSchedule.findMany({
						where: nativeWhere,
						orderBy: { id: "asc" },
						take: 100,
						...(scanCursor ? { cursor: { id: scanCursor }, skip: 1 } : {}),
						select: {
							id: true,
							title: true,
							startsAt: true,
							endsAt: true,
							isAllDay: true,
							recurrence: true,
							excludedOccurrences: true,
							timezone: true,
						},
					});
					const candidates = batch.flatMap((row) => {
						const occurrence =
							row.recurrence === null
								? row
								: nextCustomerScheduleOccurrence(
										{
											...row,
											recurrence: customerScheduleRecurrence.parse(
												row.recurrence,
											),
										},
										now,
									);
						if (!occurrence || occurrence.endsAt <= now) return [];
						total++;
						return [
							{
								id: row.id,
								title: row.title,
								isAllDay: row.isAllDay,
								startsAt: occurrence.startsAt,
								endsAt: occurrence.endsAt,
							},
						];
					});
					const cursorDate = input.cursor
						? new Date(input.cursor.startsAt).getTime()
						: null;
					const tiedIds =
						input.cursor?.source === "NATIVE"
							? candidates
									.filter((row) => row.startsAt.getTime() === cursorDate)
									.map((row) => row.id)
							: [];
					const followingIds = new Set(
						tiedIds.length && input.cursor
							? (
									await tx.customerSchedule.findMany({
										where: { id: { in: tiedIds, gt: input.cursor.id } },
										select: { id: true },
									})
								).map((row) => row.id)
							: [],
					);
					native.push(
						...candidates.filter(
							(row) =>
								!input.cursor ||
								row.startsAt.getTime() > (cursorDate ?? 0) ||
								(row.startsAt.getTime() === cursorDate &&
									input.cursor.source === "NATIVE" &&
									followingIds.has(row.id)),
						),
					);
					native.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
					native = native.slice(0, input.pageSize + 1);
					if (batch.length < 100) break;
					scanCursor = batch.at(-1)?.id;
				}
				const ordered = [
					...synced.map((row) => ({ ...row, source: "SYNCED" as const })),
					...native.map((row) => ({
						...row,
						source: "NATIVE" as const,
						status: "confirmed",
					})),
				].sort(
					(a, b) =>
						a.startsAt.getTime() - b.startsAt.getTime() ||
						(a.source < b.source ? -1 : a.source > b.source ? 1 : 0),
				);
				const rows = ordered.slice(0, input.pageSize);
				const last = rows.at(-1);
				return {
					rows: rows.map((row) => ({
						...row,
						startsAt: row.startsAt.toISOString(),
						endsAt: row.endsAt.toISOString(),
					})),
					total,
					nextCursor:
						ordered.length > input.pageSize && last
							? {
									id: last.id,
									source: last.source,
									startsAt: last.startsAt.toISOString(),
								}
							: null,
					pageSize: input.pageSize,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}
}
