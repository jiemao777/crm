import { ActivityType, type Db, type Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTimeZone } from "@crm/db/customer-time-zone";
import {
	readableMailActivities,
	readableMailMessages,
} from "@crm/db/mail-access";
import { Injectable } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import { workbenchSalesOrderScope } from "../deals/sales-order-scope";
import { quotationFxTaskQuotationId } from "../quotations/quotation-fx-alert.service";
import { sampleFollowUpTarget } from "../reminders/reminders.service";
import { hubCompanies } from "./action-hub-context";
import type {
	DashboardSummaryInput,
	DashboardTaskPageInput,
} from "./dashboard.contracts";
import {
	BUSINESS_TIME_ZONE,
	comparePriorityCustomers,
	nextLocalDay,
} from "./dashboard-workbench";
import { timelinessRates } from "./workbench-timeliness";

const OWNER_SELECT = {
	id: true,
	name: true,
	email: true,
	image: true,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

const TIMELINESS_WINDOW_DAYS = 30;

function personalTaskFilter(actingUserId: string): Prisma.ActivityWhereInput {
	return {
		type: ActivityType.TASK,
		completedAt: null,
		createdById: actingUserId,
	};
}

const taskSelect = {
	id: true,
	subject: true,
	dueAt: true,
	meta: true,
	company: { select: { id: true, name: true } },
	deal: { select: { id: true, name: true } },
} as const;

function taskWindow(
	bucket: DashboardTaskPageInput["bucket"],
	now: Date,
	dayEnd: Date,
) {
	return bucket === "today" ? { gte: now, lt: dayEnd } : { lt: now };
}

@Injectable()
export class DashboardService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async taskCustomers(
		tasks: { company: { id: string } | null }[],
		userId: string,
		enabled: boolean | undefined,
		mine: boolean,
	) {
		const ids = enabled
			? tasks.flatMap((task) => (task.company ? [task.company.id] : []))
			: [];
		if (!ids.length) return hubCompanies(this.db, [], null, {});
		const authorization = new AccessService(this.db).requestAuthorization(
			userId,
		);
		const effective = await authorization.effective();
		const visible = grantScopes(effective.grants, "company", "read").length
			? await authorization.companyReadScope()
			: null;
		return hubCompanies(
			this.db,
			ids,
			visible,
			workbenchSalesOrderScope(effective.grants, userId, mine),
		);
	}

	async tasks(
		actingUserId: string,
		input: DashboardTaskPageInput,
		now = new Date(),
	) {
		const dayEnd = nextLocalDay(now, BUSINESS_TIME_ZONE);
		const cursorDate = new Date(input.cursor.dueAt);
		const rows = await this.db.activity.findMany({
			where: {
				...personalTaskFilter(actingUserId),
				dueAt: taskWindow(input.bucket, now, dayEnd),
				OR: [
					{ dueAt: { gt: cursorDate } },
					{ dueAt: cursorDate, id: { gt: input.cursor.id } },
				],
			},
			orderBy: [{ dueAt: "asc" }, { id: "asc" }],
			take: 11,
			select: taskSelect,
		});
		const customers = await this.taskCustomers(
			rows,
			actingUserId,
			input.actionHub,
			input.scope !== "everyone",
		);
		return {
			items: rows.slice(0, 10).map(({ dueAt, meta, ...task }) => ({
				...task,
				quotationId: quotationFxTaskQuotationId(task.id, meta),
				sampleTarget: sampleFollowUpTarget(task.id, meta),
				...(input.actionHub
					? {
							customerContext: task.company
								? (customers.get(task.company.id) ?? null)
								: null,
						}
					: {}),
				dueAt: dueAt?.toISOString() ?? null,
			})),
			hasMore: rows.length > 10,
		};
	}

	async summary(
		actingUserId: string,
		input: DashboardSummaryInput,
		now = new Date(),
	) {
		const mine = input.scope === "me";

		const timeZone = BUSINESS_TIME_ZONE;
		const dayEnd = nextLocalDay(now, timeZone);
		const personalTasks = personalTaskFilter(actingUserId);
		const overdueWhere = {
			...personalTasks,
			dueAt: taskWindow("overdue", now, dayEnd),
		};
		const todayWhere = {
			...personalTasks,
			dueAt: taskWindow("today", now, dayEnd),
		};
		const pendingWhere = { ...personalTasks, dueAt: { lt: dayEnd } };
		const openOrderWhere: Prisma.SalesOrderWhereInput = {
			AND: [
				{
					legacySource: null,
					status: { notIn: ["COMPLETED", "CANCELLED"] },
				},
				workbenchSalesOrderScope(
					currentAccess()?.grants ?? [],
					actingUserId,
					mine,
				),
			],
		};
		const companyScope = currentAccess()?.scopes.Company ?? {};

		const [
			overdueTasks,
			recentActivity,
			todayTasks,
			todayTaskCount,
			overdueTaskCount,
			dueCompanies,
			openCompanies,
		] = await Promise.all([
			this.db.activity.findMany({
				where: overdueWhere,
				orderBy: [{ dueAt: "asc" }, { id: "asc" }],
				take: 10,
				select: taskSelect,
			}),
			this.db.activity.findMany({
				where: {
					...(mine ? { createdById: actingUserId } : {}),
					AND: [
						readableMailActivities(actingUserId),
						{
							OR: [
								{ emailThreadId: null },
								{
									emailThread: {
										messages: {
											none: { NOT: readableMailMessages(actingUserId) },
										},
									},
								},
							],
						},
					],
				},
				orderBy: [{ createdAt: "desc" }],
				take: 12,
				select: {
					id: true,
					type: true,
					subject: true,
					body: true,
					createdAt: true,
					meta: true,
					createdBy: { select: OWNER_SELECT },
					company: { select: { id: true, name: true } },
				},
			}),
			this.db.activity.findMany({
				where: todayWhere,
				orderBy: [{ dueAt: "asc" }, { id: "asc" }],
				take: 10,
				select: taskSelect,
			}),
			this.db.activity.count({ where: todayWhere }),
			this.db.activity.count({ where: overdueWhere }),
			this.db.activity.groupBy({
				by: ["companyId"],
				where: {
					...pendingWhere,
					companyId: { not: null },
					company: { is: companyScope },
				},
				_min: { dueAt: true },
				orderBy: [{ _min: { dueAt: "asc" } }, { companyId: "asc" }],
				take: 6,
			}),
			this.db.salesOrder.groupBy({
				by: ["companyId"],
				where: { AND: [openOrderWhere, { company: { is: companyScope } }] },
				_min: { expectedDeliveryDate: true },
				orderBy: [
					{ _min: { expectedDeliveryDate: "asc" } },
					{ companyId: "asc" },
				],
				take: 6,
			}),
		]);

		const companyIds = [
			...new Set(
				[...dueCompanies, ...openCompanies]
					.map((entry) => entry.companyId)
					.filter((id): id is string => id !== null),
			),
		];
		const companies = companyIds.length
			? await this.db.company.findMany({
					where: { id: { in: companyIds } },
					select: {
						id: true,
						name: true,
						iconUrl: true,
						iconDarkUrl: true,
						iconTone: true,
						customerLevel: true,
						timezone: true,
						countryCode: true,
						country: true,
						_count: {
							select: {
								activities: { where: pendingWhere },
								salesOrders: { where: openOrderWhere },
							},
						},
						activities: {
							where: pendingWhere,
							orderBy: [{ dueAt: "asc" }, { id: "asc" }],
							take: 1,
							select: { dueAt: true },
						},
						salesOrders: {
							where: openOrderWhere,
							orderBy: [
								{ expectedDeliveryDate: { sort: "asc", nulls: "last" } },
								{ id: "asc" },
							],
							take: 1,
							select: { expectedDeliveryDate: true },
						},
					},
				})
			: [];
		const priorityCustomers = companies
			.map(
				({
					_count,
					activities,
					salesOrders,
					timezone,
					countryCode,
					country,
					...company
				}) => ({
					...company,
					country,
					localTimeZone: customerTimeZone({ timezone, countryCode, country }),
					dueTaskCount: _count.activities,
					openOrderCount: _count.salesOrders,
					nextDueAt: activities[0]?.dueAt?.toISOString() ?? null,
					nextDeliveryDate:
						salesOrders[0]?.expectedDeliveryDate?.toISOString() ?? null,
				}),
			)
			.filter((company) => company.dueTaskCount || company.openOrderCount)
			.sort(comparePriorityCustomers)
			.slice(0, 6);

		const timelinessStart = new Date(
			now.getTime() - TIMELINESS_WINDOW_DAYS * DAY_MS,
		);
		const timelinessWhere = {
			executorId: actingUserId,
			dueAt: { gt: timelinessStart, lte: now },
		};
		const timelinessSelect = {
			status: true,
			dueAt: true,
			completedAt: true,
		} as const;
		const [followUpTaskRows, mailReplyTaskRows] = await Promise.all([
			this.db.customerFollowTask.findMany({
				where: timelinessWhere,
				select: timelinessSelect,
			}),
			this.db.customerMailReplyTask.findMany({
				where: timelinessWhere,
				select: timelinessSelect,
			}),
		]);
		const timeliness = {
			windowDays: TIMELINESS_WINDOW_DAYS,
			followUp: timelinessRates(followUpTaskRows, timelinessStart, now),
			mailReply: timelinessRates(mailReplyTaskRows, timelinessStart, now),
		};

		const customers = await this.taskCustomers(
			[...todayTasks, ...overdueTasks],
			actingUserId,
			input.actionHub,
			mine,
		);
		return {
			scope: input.scope,
			workday: { timeZone, endsAt: dayEnd.toISOString() },
			todayTaskCount,
			overdueTaskCount,
			todayTasks: todayTasks.map(({ dueAt, meta, ...task }) => ({
				...task,
				quotationId: quotationFxTaskQuotationId(task.id, meta),
				sampleTarget: sampleFollowUpTarget(task.id, meta),
				...(input.actionHub
					? {
							customerContext: task.company
								? (customers.get(task.company.id) ?? null)
								: null,
						}
					: {}),
				dueAt: dueAt?.toISOString() ?? null,
			})),
			priorityCustomers,
			timeliness,
			overdueTasks: overdueTasks.map(({ dueAt, meta, ...task }) => ({
				...task,
				quotationId: quotationFxTaskQuotationId(task.id, meta),
				sampleTarget: sampleFollowUpTarget(task.id, meta),
				...(input.actionHub
					? {
							customerContext: task.company
								? (customers.get(task.company.id) ?? null)
								: null,
						}
					: {}),
				dueAt: dueAt?.toISOString() ?? null,
			})),
			recentActivity: recentActivity.map(({ createdAt, meta, ...entry }) => ({
				...entry,
				createdAt: createdAt.toISOString(),
				meta: meta as Record<string, unknown> | null,
			})),
		};
	}
}
