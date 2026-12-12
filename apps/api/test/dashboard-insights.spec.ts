import { expect, test } from "bun:test";
import { type Db, Prisma } from "@crm/db";
import { DashboardInsightsService } from "../src/dashboard/dashboard-insights.service";

const now = new Date("2026-10-08T09:00:00Z");
const dueAt = new Date("2026-10-02T03:00:00Z");

function fixture(orderDate = new Date("2026-10-08T08:00:00Z")) {
	const reads = { member: 0, executor: 0, paymentCount: 0 };
	const orderQueries: Prisma.SalesOrderWhereInput[] = [];
	const paymentQueries: Prisma.PaymentWhereInput[] = [];
	const users = Array.from({ length: 20 }, (_, i) => ({
		id: String(i),
		name: String(i),
		image: null,
	}));
	const tasks = users.map((user) => ({
		get executorId() {
			reads.executor++;
			return user.id;
		},
		status: "DONE",
		completedAt: dueAt,
		dueAt,
	}));
	const order = {
		id: "ord",
		companyId: "c",
		deal: { ownerId: "1" },
		company: { ownerId: "2" },
		currency: "CNY",
		exchangeRate: null,
		totalAmount: new Prisma.Decimal(6),
		orderDate,
		createdAt: dueAt,
		payments: [],
		importedReceivedCny: null,
		importedOutstandingCny: null,
	};
	const empty = {
		findMany: async () => [],
		groupBy: async () => [],
		count: async () => 0,
	};
	const db = {
		user: {
			findUnique: async () => ({ disabledAt: null }),
			findMany: async () => users,
		},
		member: {
			...empty,
			findUnique: async () => {
				reads.member++;
				return { role: "admin" };
			},
		},
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: { findUnique: async () => null },
		accessRole: empty,
		customerPoolRule: empty,
		customerFollowTask: { findMany: async () => tasks },
		customerMailReplyTask: { findMany: async () => tasks },
		mailWork: empty,
		emailThread: empty,
		activity: {
			...empty,
			findMany: async () => [
				{ createdAt: new Date("2026-09-30T15:59:59.999Z") },
				{ createdAt: new Date("2026-09-30T16:00:00Z") },
			],
		},
		shipment: empty,
		company: empty,
		payment: {
			...empty,
			findMany: async ({
				where,
				select,
			}: {
				where: Prisma.PaymentWhereInput;
				select: Prisma.PaymentSelect;
			}) => {
				if (!select.receivedAt) return [];
				paymentQueries.push(where);
				return ["2026-10-08", "2026-09-09", "2026-09-08"].map((date) => ({
					receivedAt: new Date(date),
					amount: new Prisma.Decimal(1),
					order,
				}));
			},
			count: async () => {
				reads.paymentCount++;
				return 3;
			},
			groupBy: async () => [
				{ orderId: "ord", _min: { expectedAt: dueAt }, _count: { _all: 3 } },
			],
		},
		salesOrder: {
			findMany: async ({
				take,
				where,
			}: {
				take?: number;
				where: Prisma.SalesOrderWhereInput;
			}) => {
				if (take) return [];
				orderQueries.push(where);
				return [order];
			},
		},
	} as unknown as Db;
	return {
		service: new DashboardInsightsService(db),
		reads,
		orderQueries,
		paymentQueries,
	};
}

const input = { scope: "everyone", period: "month" } as const;

test("Shanghai early morning includes today's date-valued orders and receipts in the last 30 calendar days", async () => {
	const { service, paymentQueries } = fixture(new Date("2026-10-08"));
	const result = await service.insights(
		"0",
		input,
		new Date("2026-10-07T18:00:00Z"),
	);
	expect(result.trends.thisMonth.orderCents).toBe(600);
	expect(result.trends.days30.at(-1)?.orderCents).toBe(600);
	expect(result.trends.days30.at(-1)?.receivedCents).toBe(100);
	expect(result.trends.days30[0]?.receivedCents).toBe(100);
	expect(paymentQueries[0]?.receivedAt).toEqual({
		gte: new Date("2026-05-01"),
		lt: new Date("2026-10-09"),
	});
});

test("workbench counts orders entered later than midnight today and attributes the deal owner first", async () => {
	const { service, orderQueries } = fixture();
	const result = await service.insights("0", input, now);
	expect(result.trends.thisMonth.orderCents).toBe(600);
	expect(result.team?.rows[1]).toMatchObject({
		orderCents: 600,
		outstandingCents: 600,
	});
	expect(result.team?.rows[2]).toMatchObject({
		orderCents: 0,
		outstandingCents: 0,
	});
	expect(result.trends.thisMonth.followUps).toBe(1);
	expect(result.trends.months6.at(-2)?.followUps).toBe(1);
	expect(orderQueries).toContainEqual(
		expect.objectContaining({
			AND: expect.arrayContaining([
				{
					OR: [
						{
							orderDate: {
								gte: new Date("2026-10-01T00:00:00Z"),
								lt: new Date("2026-10-09T00:00:00Z"),
							},
						},
						{
							orderDate: null,
							createdAt: { gte: new Date("2026-09-30T16:00:00Z"), lte: now },
						},
					],
				},
			]),
		}),
	);
});

test("workbench groups team facts once and reuses the overdue payment grouping", async () => {
	const { service, reads } = fixture();
	const result = await service.insights("0", input, now);
	expect(result.team?.rows).toHaveLength(20);
	expect(result.team?.rows[0]?.followUp.onTime).toBe(1);
	expect(result.team?.rows[0]?.mailReply.onTime).toBe(1);
	expect(result.receivables.overdueCount).toBe(3);
	expect(reads).toEqual({ member: 1, executor: 40, paymentCount: 0 });
});
