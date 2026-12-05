import { ActivityType, type Db, Prisma } from "@crm/db";
import { managedDepartmentOwnerIds } from "@crm/db/access-departments";
import { grantScopes } from "@crm/db/access-policy";
import { customerTimeZone } from "@crm/db/customer-time-zone";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { customerPoolForecast } from "../companies/customer-pool-forecast";
import { toCents } from "../crm/values";
import { InjectDatabase } from "../database/database.constants";
import { orderAmountCny } from "../deals/order-cny";
import {
	salesOrderOwnerWhere,
	workbenchSalesOrderScope,
} from "../deals/sales-order-scope";
import {
	newestCustomerMessageFirst,
	replyQueueMessages,
	visibleLastReplies,
} from "../mail-work/reply-queue";
import {
	receivableOrderSelect,
	receivableOrderWhere,
	summarizeReceivables,
} from "../receipts/receipts.logic";
import {
	cleanMailSnippet,
	hubCompanies,
	waitingMessages,
} from "./action-hub-context";
import type { DashboardInsightsInput } from "./dashboard.contracts";
import {
	BUSINESS_TIME_ZONE,
	businessDay,
	businessMonth,
} from "./dashboard-workbench";
import { timelinessRates } from "./workbench-timeliness";

const DAY_MS = 24 * 60 * 60 * 1000;
const UPCOMING_DAYS = 14;
const UPCOMING_LIMIT = 6;
const POOL_LIMIT = 5;
const INBOUND_MAIL_LIMIT = 5;
const FULFILLMENT_LIMIT = 5;
const BUSINESS_OFFSET_MS = 8 * 60 * 60 * 1000;
const FOLLOW_UP_TYPES = [
	ActivityType.NOTE,
	ActivityType.CALL,
	ActivityType.EMAIL,
	ActivityType.MEETING,
];

const SALES_STATUS_LABELS: Record<string, string> = {
	DRAFT: "草稿",
	CONFIRMED: "已确认",
	IN_PRODUCTION: "生产中",
	READY_TO_SHIP: "待出运",
	SHIPPED: "已出运",
	DELIVERED: "已送达",
	COMPLETED: "已完成",
	CANCELLED: "已取消",
};

const SHIPMENT_STATUS_LABELS: Record<string, string> = {
	DRAFT: "待安排",
	CONFIRMED: "已确认",
	SHIPPED: "已出运",
	DELIVERED: "已送达",
	CANCELLED: "已取消",
	HISTORICAL: "历史",
};

const shanghaiMonthKey = new Intl.DateTimeFormat("en-CA", {
	timeZone: BUSINESS_TIME_ZONE,
	year: "numeric",
	month: "2-digit",
});

const shanghaiDayFmt = new Intl.DateTimeFormat("zh-CN", {
	timeZone: BUSINESS_TIME_ZONE,
	month: "2-digit",
	day: "2-digit",
});

function monthKeyOf(date: Date): string {
	return shanghaiMonthKey.format(date).slice(0, 7);
}

function monthKeyFromUtcDate(date: Date): string {
	return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function buildSixMonthBuckets(now: Date) {
	const today = businessDay(now);
	const y = today.getUTCFullYear();
	const m = today.getUTCMonth();
	const buckets: {
		key: string;
		label: string;
		followUps: number;
		mailThreads: number;
		newCustomers: number;
		orderCents: number;
		orderCount: number;
		receivedCents: number;
	}[] = [];
	for (let offset = 5; offset >= 0; offset -= 1) {
		const d = new Date(Date.UTC(y, m - offset, 1));
		const key = monthKeyFromUtcDate(d);
		buckets.push({
			key,
			label: `${d.getUTCMonth() + 1}月`,
			followUps: 0,
			mailThreads: 0,
			newCustomers: 0,
			orderCents: 0,
			orderCount: 0,
			receivedCents: 0,
		});
	}
	const firstDate = new Date(Date.UTC(y, m - 5, 1));
	return {
		buckets,
		firstDate,
		firstInstant: new Date(firstDate.getTime() - BUSINESS_OFFSET_MS),
	};
}

function buildThirtyDayBuckets(now: Date) {
	const endMs = now.getTime();
	const bucketSpanMs = 5 * DAY_MS;
	const startMs = endMs - 6 * bucketSpanMs;
	const buckets: {
		key: string;
		label: string;
		startMs: number;
		endMs: number;
		followUps: number;
		mailThreads: number;
		newCustomers: number;
		orderCents: number;
		orderCount: number;
		receivedCents: number;
	}[] = [];
	for (let i = 0; i < 6; i += 1) {
		const bStart = startMs + i * bucketSpanMs;
		const bEnd = bStart + bucketSpanMs;
		buckets.push({
			key: `d${i}`,
			label: shanghaiDayFmt.format(new Date(bEnd)),
			startMs: bStart,
			endMs: bEnd,
			followUps: 0,
			mailThreads: 0,
			newCustomers: 0,
			orderCents: 0,
			orderCount: 0,
			receivedCents: 0,
		});
	}
	return { buckets, startMs };
}

const ACTIVE_ORDER: Prisma.SalesOrderWhereInput = {
	legacySource: null,
	status: { not: "CANCELLED" },
	company: { is: { poolState: "PRIVATE" } },
};

function periodStart(period: DashboardInsightsInput["period"], now: Date) {
	if (period === "month") return businessMonth(now).instantStart;
	return new Date(now.getTime() - (period === "week" ? 7 : 30) * DAY_MS);
}

@Injectable()
export class DashboardInsightsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async insights(
		userId: string,
		input: DashboardInsightsInput,
		now = new Date(),
	) {
		const mine = input.scope === "me";
		const access = new AccessService(this.db);
		const effective = await access.effective(userId);
		const visibleCompany = await this.visibleCompanyScope(access, userId);
		const mailAllowed =
			grantScopes(effective.grants, "mail", "read").length > 0;
		const orderScope = workbenchSalesOrderScope(effective.grants, userId, mine);
		const shipmentScopes = grantScopes(effective.grants, "shipment", "read");
		const shipmentScope: Prisma.ShipmentWhereInput =
			shipmentScopes.includes("all") && !mine
				? {}
				: shipmentScopes.length
					? { ownerId: userId }
					: { id: { in: [] } };
		const [
			{ overdueDates, ...receivables },
			pool,
			team,
			trends,
			inbound,
			fulfillment,
			customerStats,
			waiting,
		] = await Promise.all([
			this.receivables(orderScope, now),
			this.poolSoon(visibleCompany, userId, mine, now),
			mine ? Promise.resolve(null) : this.teamMembers(userId, effective),
			this.trends(visibleCompany, userId, mine, now, orderScope),
			mailAllowed
				? this.inboundMail(userId, now)
				: { source: "recent" as const, count: 0, items: [] },
			this.fulfillment(visibleCompany, now, orderScope, shipmentScope),
			this.customerStats(visibleCompany, userId, mine, now),
			input.actionHub && mailAllowed
				? waitingMessages(this.db, userId, visibleCompany, now)
				: [],
		]);
		const customers = await hubCompanies(
			this.db,
			input.actionHub
				? [
						...inbound.items.flatMap((m) => (m.company ? [m.company.id] : [])),
						...waiting.map((m) => m.companyId),
					]
				: [],
			visibleCompany,
			orderScope,
		);
		const inboundMail = {
			...inbound,
			items: inbound.items.map((item) => {
				const context = item.company
					? customers.get(item.company.id)
					: undefined;
				return {
					...item,
					company: input.actionHub ? (context ?? null) : item.company,
					localTimeZone: context?.localTimeZone ?? null,
					activeOrder: context?.activeOrder ?? null,
				};
			}),
		};
		const waitingReply = {
			items: waiting.map((row) => ({
				...row,
				company: customers.get(row.companyId) ?? null,
				activeOrder: customers.get(row.companyId)?.activeOrder ?? null,
			})),
		};
		const poolDates = new Map(
			pool?.rows.slice(0, 6).map((row) => [row.id, row.dueAt]),
		);
		const ids = [...new Set([...overdueDates.keys(), ...poolDates.keys()])];
		const signalCompanies = ids.length
			? await this.db.company.findMany({
					where: { id: { in: ids } },
					select: {
						id: true,
						name: true,
						timezone: true,
						countryCode: true,
						country: true,
						iconUrl: true,
						iconDarkUrl: true,
						iconTone: true,
					},
				})
			: [];
		return {
			scope: input.scope,
			prioritySignals: signalCompanies.map(
				({ timezone, countryCode, country, ...company }) => ({
					...company,
					localTimeZone: customerTimeZone({ timezone, countryCode, country }),
					overdueDate: overdueDates.get(company.id) ?? null,
					poolDate: poolDates.get(company.id) ?? null,
				}),
			),
			receivables,
			poolSoon: pool
				? {
						total: pool.rows.length,
						rows: pool.rows.slice(0, POOL_LIMIT),
					}
				: null,
			team: team
				? await this.teamReport(
						team,
						input.period,
						now,
						pool?.rows ?? [],
						orderScope,
					)
				: null,
			trends,
			waitingReply,
			inboundMail,
			fulfillment,
			customerStats,
		};
	}

	private async visibleCompanyScope(
		access: AccessService,
		userId: string,
	): Promise<Prisma.CompanyWhereInput | null> {
		try {
			await access.assert(userId, "company", "read");
			return (await access.scope(
				userId,
				"company",
				"read",
			)) as Prisma.CompanyWhereInput;
		} catch (error) {
			if (error instanceof ForbiddenException) return null;
			throw error;
		}
	}

	private async customerStats(
		visible: Prisma.CompanyWhereInput | null,
		userId: string,
		mine: boolean,
		now: Date,
	) {
		const month = businessMonth(now);
		const poolRuleEnabledCount = await this.db.customerPoolRule.count({
			where: { enabled: true },
		});
		if (!visible) {
			return {
				privateTotal: 0,
				newThisMonth: 0,
				poolRuleEnabledCount,
			};
		}
		const baseWhere: Prisma.CompanyWhereInput = mine
			? { AND: [visible, { poolState: "PRIVATE", ownerId: userId }] }
			: { AND: [visible, { poolState: "PRIVATE" }] };
		const [privateTotal, newThisMonth] = await Promise.all([
			this.db.company.count({ where: baseWhere }),
			this.db.company.count({
				where: {
					AND: [
						baseWhere,
						{ createdAt: { gte: month.instantStart, lte: now } },
					],
				},
			}),
		]);
		return {
			privateTotal,
			newThisMonth,
			poolRuleEnabledCount,
		};
	}

	private async trends(
		visible: Prisma.CompanyWhereInput | null,
		userId: string,
		mine: boolean,
		now: Date,
		orderScope: Prisma.SalesOrderWhereInput,
	) {
		const six = buildSixMonthBuckets(now);
		const thirty = buildThirtyDayBuckets(now);
		const monthMap = new Map(six.buckets.map((b) => [b.key, b]));
		const currentMonthKey = monthKeyOf(now);
		const ownedOrders: Prisma.SalesOrderWhereInput = {
			AND: [ACTIVE_ORDER, orderScope],
		};
		const companyWhere: Prisma.CompanyWhereInput | null = visible
			? mine
				? { AND: [visible, { poolState: "PRIVATE", ownerId: userId }] }
				: { AND: [visible, { poolState: "PRIVATE" }] }
			: null;
		const readable = readableMailMessages(userId);
		const [followUps, mailThreads, newCompanies, orders, payments] =
			await Promise.all([
				this.db.activity.findMany({
					where: {
						...(mine ? { createdById: userId } : {}),
						type: { in: FOLLOW_UP_TYPES },
						companyId: { not: null },
						emailThreadId: null,
						createdAt: { gte: six.firstInstant, lte: now },
					},
					select: { createdAt: true },
				}),
				this.db.emailThread.findMany({
					where: {
						companyId: { not: null },
						lastMessageAt: { gte: six.firstInstant, lte: now },
						messages: { some: readable },
					},
					select: { lastMessageAt: true },
				}),
				companyWhere
					? this.db.company.findMany({
							where: {
								AND: [
									companyWhere,
									{ createdAt: { gte: six.firstInstant, lte: now } },
								],
							},
							select: { createdAt: true },
						})
					: Promise.resolve([]),
				this.db.salesOrder.findMany({
					where: {
						AND: [
							ownedOrders,
							{
								OR: [
									{ orderDate: { gte: six.firstDate } },
									{
										orderDate: null,
										createdAt: { gte: six.firstInstant, lte: now },
									},
								],
							},
						],
					},
					select: {
						currency: true,
						totalAmount: true,
						exchangeRate: true,
						orderDate: true,
						createdAt: true,
					},
				}),
				this.db.payment.findMany({
					where: {
						receivedAt: { gte: six.firstDate, lte: now },
						order: { is: ownedOrders },
					},
					select: {
						amount: true,
						receivedAt: true,
						order: { select: { currency: true, exchangeRate: true } },
					},
				}),
			]);

		const addToDayBucket = (
			ts: number,
			apply: (b: (typeof thirty.buckets)[number]) => void,
		) => {
			if (ts < thirty.startMs || ts > now.getTime()) return;
			for (const b of thirty.buckets) {
				if (ts >= b.startMs && ts <= b.endMs) {
					apply(b);
					break;
				}
			}
		};

		for (const row of followUps) {
			const mb = monthMap.get(monthKeyOf(row.createdAt));
			if (mb) mb.followUps += 1;
			addToDayBucket(row.createdAt.getTime(), (b) => {
				b.followUps += 1;
			});
		}

		for (const row of mailThreads) {
			const mb = monthMap.get(monthKeyOf(row.lastMessageAt));
			if (mb) mb.mailThreads += 1;
			addToDayBucket(row.lastMessageAt.getTime(), (b) => {
				b.mailThreads += 1;
			});
		}

		for (const row of newCompanies) {
			const mb = monthMap.get(monthKeyOf(row.createdAt));
			if (mb) mb.newCustomers += 1;
			addToDayBucket(row.createdAt.getTime(), (b) => {
				b.newCustomers += 1;
			});
		}

		for (const order of orders) {
			const cents =
				orderAmountCny(order.currency, order.totalAmount, order.exchangeRate) ??
				0;
			const mKey = order.orderDate
				? monthKeyFromUtcDate(order.orderDate)
				: monthKeyOf(order.createdAt);
			const mb = monthMap.get(mKey);
			if (mb) {
				mb.orderCents += cents;
				mb.orderCount += 1;
			}
			const ts = order.orderDate
				? order.orderDate.getTime()
				: order.createdAt.getTime();
			addToDayBucket(ts, (b) => {
				b.orderCents += cents;
				b.orderCount += 1;
			});
		}

		for (const payment of payments) {
			if (!payment.receivedAt) continue;
			const cents =
				orderAmountCny(
					payment.order.currency,
					payment.amount,
					payment.order.exchangeRate,
				) ?? 0;
			const mb = monthMap.get(monthKeyFromUtcDate(payment.receivedAt));
			if (mb) mb.receivedCents += cents;
			addToDayBucket(payment.receivedAt.getTime(), (b) => {
				b.receivedCents += cents;
			});
		}

		const thisMonthBucket = monthMap.get(currentMonthKey);
		return {
			months6: six.buckets,
			days30: thirty.buckets.map(({ startMs, endMs, ...rest }) => rest),
			thisMonth: {
				orderCents: thisMonthBucket?.orderCents ?? 0,
				orderCount: thisMonthBucket?.orderCount ?? 0,
				newCustomers: thisMonthBucket?.newCustomers ?? 0,
				followUps: thisMonthBucket?.followUps ?? 0,
				receivedCents: thisMonthBucket?.receivedCents ?? 0,
			},
		};
	}

	private async inboundMail(userId: string, now: Date) {
		const visible = replyQueueMessages(userId);
		const since = new Date(now.getTime() - 30 * DAY_MS);
		const customer = { select: { id: true, name: true } } as const;
		const messages = {
			where: visible,
			orderBy: newestCustomerMessageFirst,
			take: 1,
			select: {
				id: true,
				sentAt: true,
				subject: true,
				fromName: true,
				fromEmail: true,
				direction: true,
				snippet: true,
				_count: { select: { attachments: true } },
			},
		} satisfies Prisma.EmailThread$messagesArgs;
		const queue = await this.db.mailWork.findMany({
			where: {
				ownerId: userId,
				status: "NEEDS_REPLY",
				OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }],
				thread: { messages: { some: visible } },
			},
			orderBy: [{ updatedAt: "asc" }, { threadId: "asc" }],
			take: INBOUND_MAIL_LIMIT,
			select: {
				lastInboundId: true,
				version: true,
				thread: { select: { id: true, company: customer, messages } },
			},
		});
		const source: "queue" | "recent" = queue.length ? "queue" : "recent";
		const loadRecentThreads = (cutoff: Date) =>
			this.db.emailThread.findMany({
				where: {
					companyId: { not: null },
					lastMessageAt: { gte: cutoff },
					OR: [{ work: null }, { work: { is: { NOT: { ownerId: userId } } } }],
					messages: { some: { ...visible, sentAt: { gte: cutoff } } },
				},
				orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
				take: 30,
				select: {
					id: true,
					company: customer,
					messages: {
						...messages,
						orderBy: [{ sentAt: "desc" }, { id: "desc" }],
					},
				},
			});
		let threads = queue.length
			? queue.map((row) => row.thread)
			: await loadRecentThreads(since);
		if (!queue.length && threads.length === 0) {
			threads = await loadRecentThreads(new Date(now.getTime() - 90 * DAY_MS));
		}
		const lastReplies = await visibleLastReplies(this.db, userId, queue);
		const versions = new Map(queue.map((w) => [w.thread.id, w.version]));
		const memberEmails =
			source === "recent"
				? new Set(
						(
							await this.db.member.findMany({
								select: { user: { select: { email: true } } },
							})
						).map((m) => m.user.email.trim().toLowerCase()),
					)
				: null;
		const items = threads
			.flatMap((thread) => {
				const msg = lastReplies.get(thread.id) ?? thread.messages[0];
				if (!msg) return [];
				if (source === "recent") {
					if (msg.direction !== "INBOUND") return [];
					if (
						memberEmails &&
						msg.fromEmail &&
						memberEmails.has(msg.fromEmail.trim().toLowerCase())
					) {
						return [];
					}
				}
				return [
					{
						threadId: thread.id,
						messageId: msg.id,
						snippet: cleanMailSnippet(msg.snippet),
						attachmentCount: msg._count?.attachments ?? 0,
						version: versions.get(thread.id) ?? null,
						workItemId: versions.has(thread.id) ? thread.id : null,
						subject: msg.subject?.trim() || "(无主题)",
						fromName: msg.fromName,
						fromEmail: msg.fromEmail,
						lastMessageAt: msg.sentAt.toISOString(),
						company: thread.company,
					},
				];
			})
			.slice(0, INBOUND_MAIL_LIMIT);
		return { source, count: items.length, items };
	}

	private async fulfillment(
		visible: Prisma.CompanyWhereInput | null,
		now: Date,
		orderScope: Prisma.SalesOrderWhereInput,
		shipmentScope: Prisma.ShipmentWhereInput,
	) {
		const horizon = new Date(now.getTime() + 30 * DAY_MS);
		const orderWhere: Prisma.SalesOrderWhereInput = {
			AND: [
				{
					legacySource: null,
					status: { notIn: ["COMPLETED", "CANCELLED"] },
					company: { is: { poolState: "PRIVATE", ...(visible ?? {}) } },
				},
				orderScope,
			],
		};
		const [shipments, datedOrders] = await Promise.all([
			this.db.shipment.findMany({
				where: {
					legacySource: null,
					status: { notIn: ["DELIVERED", "CANCELLED", "HISTORICAL"] },
					...shipmentScope,
					...(visible ? { company: { is: visible } } : {}),
					OR: [
						{ etd: { lte: horizon } },
						{ etd: null, shipmentDate: { lte: horizon } },
					],
				},
				orderBy: [{ etd: "asc" }, { shipmentDate: "asc" }],
				take: FULFILLMENT_LIMIT,
				select: {
					id: true,
					shipmentNumber: true,
					etd: true,
					shipmentDate: true,
					status: true,
					portOfLoading: true,
					portOfDischarge: true,
					company: { select: { id: true, name: true } },
				},
			}),
			this.db.salesOrder.findMany({
				where: {
					AND: [
						orderWhere,
						{ expectedDeliveryDate: { not: null, lte: horizon } },
					],
				},
				orderBy: [{ expectedDeliveryDate: "asc" }, { id: "asc" }],
				take: FULFILLMENT_LIMIT,
				select: {
					id: true,
					orderNumber: true,
					expectedDeliveryDate: true,
					status: true,
					statusOption: { select: { name: true } },
					currency: true,
					totalAmount: true,
					company: { select: { id: true, name: true } },
				},
			}),
		]);

		const scheduled = [
			...shipments.map((s) => {
				const d = s.etd ?? s.shipmentDate;
				const route =
					s.portOfLoading && s.portOfDischarge
						? `${s.portOfLoading} → ${s.portOfDischarge}`
						: "出运安排";
				return {
					kind: "shipment" as const,
					id: s.id,
					title: s.shipmentNumber,
					subtitle: route,
					date: d ? d.toISOString() : null,
					statusLabel: SHIPMENT_STATUS_LABELS[s.status] ?? s.status,
					company: s.company,
					amountCents: null as number | null,
					currency: null as string | null,
				};
			}),
			...datedOrders.map((o) => ({
				kind: "delivery" as const,
				id: o.id,
				title: o.orderNumber,
				subtitle: "预计交货",
				date: o.expectedDeliveryDate?.toISOString() ?? null,
				statusLabel:
					o.statusOption?.name ?? SALES_STATUS_LABELS[o.status] ?? o.status,
				company: o.company,
				amountCents: toCents(o.totalAmount),
				currency: o.currency,
			})),
		]
			.sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"))
			.slice(0, FULFILLMENT_LIMIT);

		if (scheduled.length > 0) {
			return {
				mode: "scheduled" as const,
				items: scheduled,
			};
		}

		const activeOrders = await this.db.salesOrder.findMany({
			where: orderWhere,
			orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
			take: FULFILLMENT_LIMIT,
			select: {
				id: true,
				orderNumber: true,
				orderDate: true,
				status: true,
				statusOption: { select: { name: true } },
				currency: true,
				totalAmount: true,
				company: { select: { id: true, name: true } },
			},
		});
		return {
			mode: "active" as const,
			items: activeOrders.map((o) => ({
				kind: "order" as const,
				id: o.id,
				title: o.orderNumber,
				subtitle:
					o.statusOption?.name ?? SALES_STATUS_LABELS[o.status] ?? o.status,
				date: o.orderDate?.toISOString() ?? null,
				statusLabel:
					o.statusOption?.name ?? SALES_STATUS_LABELS[o.status] ?? o.status,
				company: o.company,
				amountCents: toCents(o.totalAmount),
				currency: o.currency,
			})),
		};
	}

	private async receivables(
		orderScope: Prisma.SalesOrderWhereInput,
		now: Date,
	) {
		const where: Prisma.SalesOrderWhereInput = {
			AND: [receivableOrderWhere(), orderScope],
		};
		const month = businessMonth(now);
		const today = businessDay(now);
		const horizon = new Date(now.getTime() + UPCOMING_DAYS * DAY_MS);
		const [orders, receivedThisMonth, upcoming, overdueCount, overdueOrders] =
			await Promise.all([
				this.db.salesOrder.findMany({
					where,
					select: receivableOrderSelect,
				}),
				this.db.payment.findMany({
					where: {
						receivedAt: { gte: month.dateStart, lt: month.dateEnd },
						order: { is: where },
					},
					select: {
						amount: true,
						order: { select: { currency: true, exchangeRate: true } },
					},
				}),
				this.db.payment.findMany({
					where: {
						receivedAt: null,
						expectedAt: { not: null, lte: horizon },
						order: { is: where },
					},
					orderBy: [{ expectedAt: "asc" }, { id: "asc" }],
					take: UPCOMING_LIMIT,
					select: {
						id: true,
						kind: true,
						amount: true,
						expectedAt: true,
						order: {
							select: {
								id: true,
								orderNumber: true,
								currency: true,
								company: {
									select: {
										id: true,
										name: true,
										owner: { select: { id: true, name: true } },
									},
								},
								deal: {
									select: {
										owner: { select: { id: true, name: true } },
									},
								},
							},
						},
					},
				}),
				this.db.payment.count({
					where: {
						receivedAt: null,
						expectedAt: { lt: today },
						order: { is: where },
					},
				}),
				this.db.payment.groupBy({
					by: ["orderId"],
					where: {
						receivedAt: null,
						expectedAt: { lt: today },
						order: { is: where },
					},
					_min: { expectedAt: true },
					orderBy: [{ _min: { expectedAt: "asc" } }, { orderId: "asc" }],
				}),
			]);
		const summary = summarizeReceivables(orders);
		const companyByOrder = new Map(
			orders.map((order) => [order.id, order.companyId]),
		);
		const overdueDates = new Map<string, string>();
		for (const order of overdueOrders) {
			const companyId = companyByOrder.get(order.orderId);
			const date = order._min.expectedAt;
			if (companyId && date && !overdueDates.has(companyId))
				overdueDates.set(companyId, date.toISOString());
			if (overdueDates.size === UPCOMING_LIMIT) break;
		}
		let receivedCents = 0;
		let unconvertedPayments = 0;
		for (const payment of receivedThisMonth) {
			const cents = orderAmountCny(
				payment.order.currency,
				payment.amount,
				payment.order.exchangeRate,
			);
			if (cents === null) unconvertedPayments += 1;
			else receivedCents += cents;
		}
		return {
			outstandingCents: summary.outstandingCents,
			orderCount: summary.orderCount,
			unconvertedCount: summary.unconvertedCount,
			receivedThisMonthCents: receivedCents,
			unconvertedPayments,
			overdueCount,
			overdueDates,
			upcoming: upcoming.map((payment) => ({
				id: payment.id,
				kind: payment.kind,
				amountCents: toCents(payment.amount) ?? 0,
				currency: payment.order.currency,
				expectedAt: payment.expectedAt?.toISOString() ?? null,
				overdue: payment.expectedAt ? payment.expectedAt < today : false,
				order: { id: payment.order.id, orderNumber: payment.order.orderNumber },
				company: {
					id: payment.order.company.id,
					name: payment.order.company.name,
				},
				owner: payment.order.deal?.owner ?? payment.order.company.owner,
			})),
		};
	}

	private async poolSoon(
		visible: Prisma.CompanyWhereInput | null,
		userId: string,
		mine: boolean,
		now: Date,
	) {
		if (!visible) return null;
		const forecast = await customerPoolForecast(
			this.db,
			mine ? { AND: [visible, { ownerId: userId }] } : visible,
			now,
		);
		const due = new Map(forecast.rows.map((row) => [row.companyId, row.dueAt]));
		const companies = due.size
			? await this.db.company.findMany({
					where: { id: { in: [...due.keys()] } },
					select: {
						id: true,
						name: true,
						lastActivityAt: true,
						owner: { select: { id: true, name: true } },
					},
				})
			: [];
		return {
			rows: companies
				.map((company) => ({
					id: company.id,
					name: company.name,
					owner: company.owner,
					dueAt: due.get(company.id) ?? now.toISOString(),
					lastActivityAt: company.lastActivityAt?.toISOString() ?? null,
				}))
				.sort(
					(a, b) =>
						a.dueAt.localeCompare(b.dueAt) || a.name.localeCompare(b.name),
				),
		};
	}

	private async teamMembers(
		userId: string,
		effective: Awaited<ReturnType<AccessService["effective"]>>,
	) {
		const admin =
			effective.systemRole === "owner" || effective.systemRole === "admin";
		let ids: string[] | null = null;
		if (!admin) {
			if (
				!effective.enabled ||
				!grantScopes(effective.grants, "company", "read").includes(
					"managed_department_tree",
				) ||
				!effective.managedTeamIds.length
			)
				return null;
			ids = [
				...new Set([
					userId,
					...(await managedDepartmentOwnerIds(
						this.db,
						userId,
						effective.managedTeamIds,
					)),
				]),
			];
		}
		const users = await this.db.user.findMany({
			where: {
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
				...(ids ? { id: { in: ids } } : {}),
			},
			orderBy: [{ name: "asc" }, { id: "asc" }],
			select: { id: true, name: true, image: true },
		});
		return { scope: admin ? ("all" as const) : ("managed" as const), users };
	}

	private async teamReport(
		team: NonNullable<
			Awaited<ReturnType<DashboardInsightsService["teamMembers"]>>
		>,
		period: DashboardInsightsInput["period"],
		now: Date,
		poolRows: { owner: { id: string } | null }[],
		orderScope: Prisma.SalesOrderWhereInput,
	) {
		const ids = team.users.map((user) => user.id);
		const start = periodStart(period, now);
		const firstDay = businessDay(start);
		const lastDay = businessDay(now);
		const timelinessWhere = {
			executorId: { in: ids },
			dueAt: { gt: start, lte: now },
		};
		const timelinessSelect = {
			executorId: true,
			status: true,
			dueAt: true,
			completedAt: true,
		} as const;
		const ownedOrders: Prisma.SalesOrderWhereInput = {
			AND: [orderScope, salesOrderOwnerWhere({ in: ids })],
		};
		const createdInPeriod = { gte: start, lte: now };
		const [follow, mailReply, customers, followUps, orders, receivables] =
			await Promise.all([
				this.db.customerFollowTask.findMany({
					where: timelinessWhere,
					select: timelinessSelect,
				}),
				this.db.customerMailReplyTask.findMany({
					where: timelinessWhere,
					select: timelinessSelect,
				}),
				this.db.company.groupBy({
					by: ["ownerId"],
					where: { ownerId: { in: ids }, createdAt: createdInPeriod },
					_count: { _all: true },
				}),
				this.db.activity.groupBy({
					by: ["createdById"],
					where: {
						createdById: { in: ids },
						createdAt: createdInPeriod,
						type: { in: FOLLOW_UP_TYPES },
						companyId: { not: null },
						emailThreadId: null,
					},
					_count: { _all: true },
				}),
				this.db.salesOrder.findMany({
					where: { AND: [ACTIVE_ORDER, ownedOrders] },
					select: {
						currency: true,
						totalAmount: true,
						exchangeRate: true,
						orderDate: true,
						createdAt: true,
						deal: { select: { ownerId: true } },
						company: { select: { ownerId: true } },
					},
				}),
				this.db.salesOrder.findMany({
					where: { AND: [receivableOrderWhere(), ownedOrders] },
					select: {
						...receivableOrderSelect,
						deal: { select: { ownerId: true } },
						company: { select: { ownerId: true } },
					},
				}),
			]);
		const customerCount = new Map(
			customers.map((row) => [row.ownerId, row._count._all]),
		);
		const followUpCount = new Map(
			followUps.map((row) => [row.createdById, row._count._all]),
		);
		const poolCount = new Map<string, number>();
		for (const row of poolRows)
			if (row.owner)
				poolCount.set(row.owner.id, (poolCount.get(row.owner.id) ?? 0) + 1);
		const rows = team.users.map((user) => {
			const mineOrders = orders.filter(
				(order) => (order.deal?.ownerId ?? order.company.ownerId) === user.id,
			);
			let orderCents = 0;
			for (const order of mineOrders) {
				const outside = order.orderDate
					? order.orderDate < firstDay || order.orderDate > lastDay
					: order.createdAt < start || order.createdAt > now;
				if (outside) continue;
				const cents = orderAmountCny(
					order.currency,
					order.totalAmount,
					order.exchangeRate,
				);
				if (cents !== null) orderCents += cents;
			}
			const outstanding = summarizeReceivables(
				receivables.filter(
					(order) => (order.deal?.ownerId ?? order.company.ownerId) === user.id,
				),
			);
			return {
				user,
				followUp: timelinessRates(
					follow.filter((row) => row.executorId === user.id),
					start,
					now,
				),
				mailReply: timelinessRates(
					mailReply.filter((row) => row.executorId === user.id),
					start,
					now,
				),
				newCustomers: customerCount.get(user.id) ?? 0,
				newFollowUps: followUpCount.get(user.id) ?? 0,
				orderCents,
				unconvertedOrders: outstanding.unconvertedCount,
				outstandingCents: outstanding.outstandingCents,
				poolSoon: poolCount.get(user.id) ?? 0,
			};
		});
		return {
			scope: team.scope,
			period,
			startsAt: start.toISOString(),
			rows,
		};
	}
}
