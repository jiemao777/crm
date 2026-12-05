import { describe, expect, it } from "bun:test";
import { ActivityType, type Db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { withAccess } from "../src/access/access-context";
import { dashboardSummaryInput } from "../src/dashboard/dashboard.contracts";
import { DashboardService } from "../src/dashboard/dashboard.service";
import {
	businessDay,
	businessMonth,
	comparePriorityCustomers,
	nextLocalDay,
} from "../src/dashboard/dashboard-workbench";

const NOW = new Date("2026-10-08T09:00:00.000Z");

type Task = {
	id: string;
	type: ActivityType;
	subject: string;
	createdById: string;
	completedAt: Date | null;
	dueAt: Date | null;
	company: { id: string; name: string } | null;
	deal: null;
};

type TaskWhere = {
	type?: ActivityType;
	completedAt?: null;
	createdById?: string;
	dueAt?: { gte?: Date; lt?: Date };
	OR?: [{ dueAt: { gt: Date } }, { dueAt: Date; id: { gt: string } }];
};

function task(id: string, dueAt: string | null): Task {
	return {
		id,
		type: ActivityType.TASK,
		subject: id,
		createdById: "me",
		completedAt: null,
		dueAt: dueAt ? new Date(dueAt) : null,
		company: null,
		deal: null,
	};
}

function dashboardDb(tasks: Task[] = [], withCompany = false) {
	const requests: { model: string; operation: string; args: unknown }[] = [];
	const matches = (where: TaskWhere) =>
		tasks.filter(
			(entry) =>
				entry.type === where.type &&
				entry.createdById === where.createdById &&
				entry.completedAt === where.completedAt &&
				entry.dueAt !== null &&
				(!where.OR ||
					entry.dueAt > where.OR[0].dueAt.gt ||
					(entry.dueAt.getTime() === where.OR[1].dueAt.getTime() &&
						entry.id > where.OR[1].id.gt)) &&
				(!where.dueAt?.gte || entry.dueAt >= where.dueAt.gte) &&
				(!where.dueAt?.lt || entry.dueAt < where.dueAt.lt),
		);
	const db = {
		activity: {
			findMany: async (args: { where: TaskWhere; take: number }) => {
				requests.push({ model: "Activity", operation: "findMany", args });
				return matches(args.where)
					.sort(
						(a, b) =>
							(a.dueAt?.getTime() ?? 0) - (b.dueAt?.getTime() ?? 0) ||
							a.id.localeCompare(b.id),
					)
					.slice(0, args.take);
			},
			count: async (args: { where: TaskWhere }) => matches(args.where).length,
			groupBy: async (args: unknown) => {
				requests.push({ model: "Activity", operation: "groupBy", args });
				return withCompany
					? [{ companyId: "company-1", _min: { dueAt: NOW } }]
					: [];
			},
		},
		deal: {
			findMany: async () => [],
			groupBy: async () => [],
		},
		salesOrder: {
			groupBy: async (args: unknown) => {
				requests.push({ model: "SalesOrder", operation: "groupBy", args });
				return [];
			},
		},
		customerFollowTask: { findMany: async () => [] },
		customerMailReplyTask: { findMany: async () => [] },
		company: {
			findMany: async (args: unknown) => {
				requests.push({ model: "Company", operation: "findMany", args });
				return [
					{
						id: "company-1",
						name: "Customer",
						iconUrl: null,
						iconDarkUrl: null,
						iconTone: null,
						customerLevel: "A",
						_count: { activities: 1, salesOrders: 0 },
						activities: [{ dueAt: NOW }],
						salesOrders: [],
					},
				];
			},
		},
	} as unknown as Db;
	return { db, requests };
}

describe("dashboard workday boundaries", () => {
	it("uses the reader's calendar day rather than a rolling 24 hours", () => {
		expect(nextLocalDay(NOW, "Asia/Shanghai").toISOString()).toBe(
			"2026-10-08T16:00:00.000Z",
		);
		expect(nextLocalDay(NOW, "America/Los_Angeles").toISOString()).toBe(
			"2026-10-09T07:00:00.000Z",
		);
	});

	it("handles shorter and longer daylight saving days", () => {
		expect(
			nextLocalDay(
				new Date("2026-03-08T05:00:00.000Z"),
				"America/New_York",
			).toISOString(),
		).toBe("2026-03-09T04:00:00.000Z");
		expect(
			nextLocalDay(
				new Date("2026-11-01T04:00:00.000Z"),
				"America/New_York",
			).toISOString(),
		).toBe("2026-11-02T05:00:00.000Z");
	});

	it("rejects invalid time zones while allowing existing callers", () => {
		expect(dashboardSummaryInput.safeParse({ scope: "me" }).success).toBe(true);
		expect(
			dashboardSummaryInput.safeParse({ scope: "me", timeZone: "invalid/zone" })
				.success,
		).toBe(false);
	});
});

describe("dashboard personal tasks", () => {
	it("separates overdue and today's remaining work at exact boundaries", async () => {
		const { db } = dashboardDb([
			task("old", "2026-10-07T08:00:00.000Z"),
			task("due-now", NOW.toISOString()),
			task("later", "2026-10-08T15:59:59.999Z"),
			task("tomorrow", "2026-10-08T16:00:00.000Z"),
			task("undated", null),
			{ ...task("done", NOW.toISOString()), completedAt: NOW },
			{ ...task("other", NOW.toISOString()), createdById: "someone-else" },
		]);
		const result = await new DashboardService(db).summary(
			"me",
			{ scope: "everyone", timeZone: "Asia/Shanghai" },
			NOW,
		);
		expect(result.todayTasks.map((entry) => entry.id)).toEqual([
			"due-now",
			"later",
		]);
		expect(result.overdueTasks.map((entry) => entry.id)).toEqual(["old"]);
		expect(result.todayTaskCount).toBe(2);
		expect(result.overdueTaskCount).toBe(1);
		expect(result.workday.endsAt).toBe("2026-10-08T16:00:00.000Z");
	});

	it("continues both buckets across tied deadlines after the cursor task is completed", async () => {
		for (const bucket of ["today", "overdue"] as const) {
			const dueAt =
				bucket === "today" ? NOW.toISOString() : "2026-10-08T08:00:00.000Z";
			const tasks = Array.from({ length: 23 }, (_, i) =>
				task(String(i).padStart(2, "0"), dueAt),
			);
			const service = new DashboardService(
				dashboardDb([
					...tasks,
					{ ...task("other", dueAt), createdById: "other" },
				]).db,
			);
			const first = await service.summary(
				"me",
				{ scope: "everyone", timeZone: "America/Los_Angeles" },
				NOW,
			);
			expect(first.workday.timeZone).toBe("Asia/Shanghai");
			expect(
				first[bucket === "today" ? "todayTasks" : "overdueTasks"].map(
					(row) => row.id,
				),
			).toEqual(tasks.slice(0, 10).map((row) => row.id));
			tasks[9]!.completedAt = NOW;
			const second = await service.tasks(
				"me",
				{ bucket, cursor: { dueAt, id: "09" } },
				NOW,
			);
			expect(second.items.map((row) => row.id)).toEqual(
				tasks.slice(10, 20).map((row) => row.id),
			);
			expect(second.hasMore).toBe(true);
			const last = await service.tasks(
				"me",
				{ bucket, cursor: { dueAt, id: "19" } },
				NOW,
			);
			expect(last.items.map((row) => row.id)).toEqual(["20", "21", "22"]);
			expect(last.hasMore).toBe(false);
		}
	});

	it("counts all matching tasks when only the first ten are shown", async () => {
		const { db } = dashboardDb(
			Array.from({ length: 12 }, (_, index) =>
				task(`task-${index}`, "2026-10-08T15:00:00.000Z"),
			),
		);
		const result = await new DashboardService(db).summary(
			"me",
			{ scope: "me", timeZone: "Asia/Shanghai" },
			NOW,
		);
		expect(result.todayTasks).toHaveLength(10);
		expect(result.todayTaskCount).toBe(12);
	});
});

describe("dashboard priority customers", () => {
	it("prioritizes actual task deadlines before expected delivery dates", () => {
		const customers = [
			{
				id: "order",
				name: "Order",
				nextDueAt: null,
				nextDeliveryDate: "2026-10-01T00:00:00.000Z",
			},
			{
				id: "later",
				name: "Later",
				nextDueAt: "2026-10-08T15:00:00.000Z",
				nextDeliveryDate: null,
			},
			{
				id: "undated",
				name: "Undated",
				nextDueAt: null,
				nextDeliveryDate: null,
			},
			{
				id: "overdue",
				name: "Overdue",
				nextDueAt: "2026-10-07T15:00:00.000Z",
				nextDeliveryDate: null,
			},
		];
		expect(
			customers.sort(comparePriorityCustomers).map((entry) => entry.id),
		).toEqual(["overdue", "later", "order", "undated"]);
	});

	it("applies customer, task and order read scopes to ranking and counts", async () => {
		const { db, requests } = dashboardDb([], true);
		const scopes = {
			Company: { ownerId: "me" },
			Activity: { createdById: "me" },
			SalesOrder: { companyId: "mine" },
		};
		const guarded = scopedDatabase(db, () => ({ scopes }));
		await withAccess(
			{
				userId: "me",
				grants: [{ resource: "sales_order", action: "read", scope: "all" }],
				scopes,
			},
			() =>
				new DashboardService(guarded).summary(
					"me",
					{ scope: "everyone", timeZone: "Asia/Shanghai" },
					NOW,
				),
		);
		const dueCandidates = requests.find(
			(entry) => entry.model === "Activity" && entry.operation === "groupBy",
		);
		expect(dueCandidates?.args).toMatchObject({
			where: {
				company: { is: scopes.Company },
				AND: [scopes.Activity],
			},
		});
		const openCandidates = requests.find(
			(entry) =>
				entry.model === "SalesOrder" &&
				(entry.args as { by: string[] }).by[0] === "companyId",
		);
		const openWhere = JSON.stringify(
			(openCandidates?.args as { where: unknown } | undefined)?.where,
		);
		expect(openWhere).toContain(
			JSON.stringify({ company: { is: scopes.Company } }),
		);
		expect(openWhere).toContain(JSON.stringify(scopes.SalesOrder));
		expect(openWhere).toContain('"legacySource":null');
		expect(openWhere).toContain('"notIn":["COMPLETED","CANCELLED"]');
		const companyRequest = requests.find((entry) => entry.model === "Company");
		expect(companyRequest?.args).toMatchObject({
			where: { AND: [scopes.Company] },
			select: {
				_count: {
					select: {
						activities: { where: { AND: [scopes.Activity] } },
						salesOrders: {
							where: { AND: expect.arrayContaining([scopes.SalesOrder]) },
						},
					},
				},
				activities: { where: { AND: [scopes.Activity] } },
				salesOrders: {
					where: { AND: expect.arrayContaining([scopes.SalesOrder]) },
				},
			},
		});
	});
});

describe("dashboard business calendar", () => {
	it("uses the Shanghai month for date-valued receipts", () => {
		const month = businessMonth(new Date("2026-11-30T17:00:00.000Z"));
		expect(month.dateStart.toISOString()).toBe("2026-12-01T00:00:00.000Z");
		expect(month.dateEnd.toISOString()).toBe("2027-01-01T00:00:00.000Z");
		expect(month.instantStart.toISOString()).toBe("2026-11-30T16:00:00.000Z");
	});

	it("keeps the previous month until Shanghai midnight", () => {
		const month = businessMonth(new Date("2026-11-30T15:59:59.999Z"));
		expect(month.dateStart.toISOString()).toBe("2026-11-01T00:00:00.000Z");
		expect(month.dateEnd.toISOString()).toBe("2026-12-01T00:00:00.000Z");
	});

	it("returns the Shanghai calendar day at UTC midnight", () => {
		expect(
			businessDay(new Date("2026-12-31T23:30:00.000Z")).toISOString(),
		).toBe("2027-01-01T00:00:00.000Z");
	});
});
