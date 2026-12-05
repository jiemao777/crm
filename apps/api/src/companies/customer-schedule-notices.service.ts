import { type Db, Prisma } from "@crm/db";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import {
	customerTaskIsActive,
	lockCustomerTaskSubjects,
} from "@crm/db/customer-task-lifecycle";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerScheduleDesktopAcknowledgeInput,
	customerScheduleDesktopInput,
	customerScheduleNoticeReadInput,
	customerScheduleNoticesInput,
	customerScheduleNotificationPreferenceInput,
} from "./customer-schedule-notices.contracts";

@Injectable()
export class CustomerScheduleNoticesService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	async acknowledgeDesktop(
		userId: string,
		raw: z.infer<typeof customerScheduleDesktopAcknowledgeInput>,
		now = new Date(),
	) {
		const input = customerScheduleDesktopAcknowledgeInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const authorized = await this.authorizedWhere(tx as Db, userId, now);
				const preference =
					await tx.customerScheduleNotificationPreference.findUnique({
						where: { userId },
					});
				if (!preference?.desktopEnabled) return { acknowledged: 0 };
				const rows = await tx.customerScheduleReminderNotice.findMany({
					where: {
						...authorized,
						id: { in: input.ids },
						readAt: null,
						desktopDeliveredAt: null,
					},
					select: {
						id: true,
						scheduleVersion: true,
						schedule: { select: { version: true, companyId: true } },
					},
				});
				await lockCustomerTaskSubjects(
					tx,
					rows.map((row) => ({ companyId: row.schedule.companyId })),
				);
				let acknowledged = 0;
				for (const row of rows) {
					if (row.scheduleVersion !== row.schedule.version) continue;
					if (
						!(await customerTaskIsActive(tx, {
							companyId: row.schedule.companyId,
						}))
					)
						continue;
					const result = await tx.customerScheduleReminderNotice.updateMany({
						where: {
							...authorized,
							id: row.id,
							scheduleVersion: row.schedule.version,
							desktopDeliveredAt: null,
							readAt: null,
						},
						data: { desktopDeliveredAt: now },
					});
					acknowledged += result.count;
				}
				if (acknowledged)
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							targetId: userId,
							action: "customer_schedule.desktop_delivery_acknowledged",
							after: { acknowledged },
						},
					});
				return { acknowledged };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
	async desktop(
		userId: string,
		raw: z.input<typeof customerScheduleDesktopInput>,
		now = new Date(),
	) {
		const input = customerScheduleDesktopInput.parse(raw);
		const startedAt = input.startedAt ? new Date(input.startedAt) : now;
		const after = input.after ? new Date(input.after) : now;
		if (startedAt > now || after > now || after < startedAt)
			throw new BadRequestException("通知查询时间无效");
		return this.db.$transaction(
			async (tx) => {
				const authorized = await this.authorizedWhere(tx as Db, userId, now);
				const preference =
					await tx.customerScheduleNotificationPreference.findUnique({
						where: { userId },
					});
				const base = { userId, preferenceVersion: preference?.version ?? null };
				if (!preference?.desktopEnabled) return { ...base, page: null };
				const page = {
					startedAt: startedAt.toISOString(),
					nextAfter: new Date(
						input.acknowledgedDelivery
							? startedAt.getTime()
							: Math.max(startedAt.getTime(), now.getTime() - 5000),
					).toISOString(),
					nextAfterId: null as string | null,
					hasMore: false,
					items: [] as { id: string }[],
				};
				if (!input.startedAt) return { ...base, page };
				const rows = await tx.customerScheduleReminderNotice.findMany({
					where: {
						...authorized,
						readAt: null,
						...(input.acknowledgedDelivery ? { desktopDeliveredAt: null } : {}),
						createdAt: { gte: startedAt, lte: now },
						OR: [
							{ createdAt: { gt: after } },
							{ createdAt: after, id: { gt: input.afterId ?? "" } },
						],
					},
					orderBy: [{ createdAt: "asc" }, { id: "asc" }],
					take: 201,
					select: {
						id: true,
						createdAt: true,
						scheduleVersion: true,
						schedule: { select: { version: true } },
					},
				});
				const candidates = rows.slice(0, 200);
				page.items = candidates
					.filter((row) => row.scheduleVersion === row.schedule.version)
					.map(({ id }) => ({ id }));
				const last = candidates.at(-1);
				if (rows.length > 200 && last) {
					page.hasMore = true;
					page.nextAfter = last.createdAt.toISOString();
					page.nextAfterId = last.id;
				}
				return { ...base, page };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}
	async preferences(userId: string) {
		await this.authorizedWhere(this.db, userId, new Date());
		const row = await this.db.customerScheduleNotificationPreference.findUnique(
			{ where: { userId } },
		);
		return {
			desktopEnabled: row?.desktopEnabled ?? false,
			version: row?.version ?? null,
		};
	}
	async savePreferences(
		userId: string,
		raw: z.infer<typeof customerScheduleNotificationPreferenceInput>,
	) {
		const input = customerScheduleNotificationPreferenceInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.authorizedWhere(tx as Db, userId, new Date());
					const current =
						await tx.customerScheduleNotificationPreference.findUnique({
							where: { userId },
						});
					if ((current?.version ?? null) !== input.version)
						throw new ConflictException("通知设置已变化，请重新读取");
					if (current && current.desktopEnabled === input.desktopEnabled)
						return {
							desktopEnabled: current.desktopEnabled,
							version: current.version,
						};
					const saved = current
						? await tx.customerScheduleNotificationPreference.update({
								where: { userId },
								data: {
									desktopEnabled: input.desktopEnabled,
									version: { increment: 1 },
								},
							})
						: await tx.customerScheduleNotificationPreference.create({
								data: { userId, desktopEnabled: input.desktopEnabled },
							});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer_schedule.notification_preferences_saved",
							targetId: userId,
							before: {
								desktopEnabled: current?.desktopEnabled ?? false,
								version: current?.version ?? null,
							},
							after: {
								desktopEnabled: saved.desktopEnabled,
								version: saved.version,
							},
						},
					});
					return {
						desktopEnabled: saved.desktopEnabled,
						version: saved.version,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2034"].includes(error.code)
			)
				throw new ConflictException("通知设置已变化，请重新读取");
			throw error;
		}
	}
	private async authorizedWhere(
		db: Db,
		userId: string,
		now: Date,
	): Promise<Prisma.CustomerScheduleReminderNoticeWhereInput> {
		await requireWorkspaceRole(db, userId);
		const access = new AccessService(db);
		await access.assert(userId, "company", "read");
		const [recycle] = await db.$queryRaw<
			Array<{ available: boolean }>
		>`SELECT to_regclass('"customerRecycleEntry"') IS NOT NULL AS available`;
		if (!recycle) throw new Error("Customer recycle availability unavailable");
		return {
			recipientId: userId,
			canceledAt: null,
			reminderAt: { lte: now },
			schedule: {
				is: {
					canceledAt: null,
					participants: { some: { userId } },
					completedAt: null,
					OR: [
						{ companyId: null },
						{
							company: {
								is: {
									poolState: "PRIVATE",
									AND: [
										await access.scope(userId, "company", "read"),
										...(recycle.available ? [activeCustomerScope()] : []),
									],
								},
							},
						},
					],
				},
			},
		};
	}
	async list(
		userId: string,
		raw: z.input<typeof customerScheduleNoticesInput>,
		now = new Date(),
	) {
		const input = customerScheduleNoticesInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const where = {
					...(await this.authorizedWhere(tx as Db, userId, now)),
					readAt: null,
				};
				if (input.cursor) {
					const anchor = await tx.customerScheduleReminderNotice.findFirst({
						where: { ...where, id: input.cursor },
						select: {
							scheduleVersion: true,
							schedule: { select: { version: true } },
						},
					});
					if (!anchor || anchor.scheduleVersion !== anchor.schedule.version)
						throw new NotFoundException("提醒分页位置已失效，请重新读取");
				}
				let cursor = input.cursor;
				const rows: Array<{
					id: string;
					scheduleId: string;
					scheduleVersion: number;
					title: string;
					company: { id: string; name: string } | null;
					reminderAt: string;
					occurrenceStartsAt: string;
					timezone: string;
					isAllDay: boolean;
				}> = [];
				while (rows.length <= input.pageSize) {
					const candidates = await tx.customerScheduleReminderNotice.findMany({
						where,
						orderBy: [{ reminderAt: "asc" }, { id: "asc" }],
						take: 100,
						...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
						include: {
							schedule: {
								select: {
									id: true,
									version: true,
									title: true,
									timezone: true,
									isAllDay: true,
									company: { select: { id: true, name: true } },
								},
							},
						},
					});
					for (const notice of candidates) {
						cursor = notice.id;
						if (notice.scheduleVersion !== notice.schedule.version) continue;
						rows.push({
							id: notice.id,
							scheduleId: notice.scheduleId,
							scheduleVersion: notice.scheduleVersion,
							title: notice.schedule.title,
							company: notice.schedule.company,
							reminderAt: notice.reminderAt.toISOString(),
							occurrenceStartsAt: notice.occurrenceStartsAt.toISOString(),
							timezone: notice.schedule.timezone,
							isAllDay: notice.schedule.isAllDay,
						});
						if (rows.length > input.pageSize) break;
					}
					if (rows.length > input.pageSize || candidates.length < 100) break;
				}
				const page = rows.slice(0, input.pageSize);
				return {
					rows: page,
					nextCursor:
						rows.length > input.pageSize ? (page.at(-1)?.id ?? null) : null,
					checkedAt: now.toISOString(),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}
	async markRead(
		userId: string,
		raw: z.infer<typeof customerScheduleNoticeReadInput>,
		now = new Date(),
	) {
		const input = customerScheduleNoticeReadInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const where = await this.authorizedWhere(tx as Db, userId, now);
				const notice = await tx.customerScheduleReminderNotice.findFirst({
					where: { ...where, id: input.id },
					include: { schedule: { select: { version: true, companyId: true } } },
				});
				if (!notice || notice.scheduleVersion !== notice.schedule.version)
					throw new NotFoundException("提醒不存在或已失效");
				if (
					!(await customerTaskIsActive(
						tx,
						{ companyId: notice.schedule.companyId },
						true,
					))
				)
					throw new NotFoundException("提醒不存在或已失效");
				if (notice.readAt)
					return { id: notice.id, readAt: notice.readAt.toISOString() };
				const changed = await tx.customerScheduleReminderNotice.updateMany({
					where: {
						...where,
						id: notice.id,
						scheduleVersion: notice.schedule.version,
						readAt: null,
					},
					data: { readAt: now },
				});
				if (changed.count !== 1)
					throw new ConflictException("提醒已变化，请重试");
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer_schedule.reminder_read",
						targetId: notice.id,
						after: {
							scheduleId: notice.scheduleId,
							scheduleVersion: notice.scheduleVersion,
							readAt: now.toISOString(),
						},
					},
				});
				return { id: notice.id, readAt: now.toISOString() };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
