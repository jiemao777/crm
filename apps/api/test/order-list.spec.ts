import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { Prisma } from "@crm/db";
import { withAccess } from "../src/access/access-context";
import { orderListInput } from "../src/deals/deals.contracts";
import { DealsService } from "../src/deals/deals.service";

function database() {
	const calls: { model: string; method: string; args: unknown }[] = [];
	const record =
		(model: string, method: string, result: (args: unknown) => unknown) =>
		async (args: unknown) => {
			calls.push({ model, method, args });
			return result(args);
		};
	const db = {
		salesOrder: {
			findMany: record("salesOrder", "findMany", () => [
				{
					id: "order",
					orderNumber: "SO-1",
					orderName: "Ocean freight Q4",
					status: "CONFIRMED",
					currency: "USD",
					totalAmount: new Prisma.Decimal("1250.50"),
					exchangeRate: new Prisma.Decimal("700"),
					additionCostAmount: null,
					importedReceivedCny: new Prisma.Decimal("1000"),
					importedOutstandingCny: null,
					payments: [],
					statusOption: { id: "option-confirmed", name: "已收定金" },
					createdAt: new Date("2026-10-01T00:00:00.000Z"),
					_count: { items: 2 },
					merchandiser: { id: "merchandiser", name: "Merchandiser" },
					company: {
						id: "company",
						name: "Acme",
						poolState: "PUBLIC",
						owner: null,
					},
					deal: {
						id: "deal",
						name: "Deal",
						inquiryNo: "00001",
						owner: { id: "owner", name: "Owner", email: null, image: null },
					},
				},
			]),
			count: record("salesOrder", "count", () => 1),
			groupBy: record("salesOrder", "groupBy", (args) => {
				const { by } = args as { by: string[] };
				switch (by[0]) {
					case "statusOptionId":
						return [
							{ statusOptionId: "option-confirmed", _count: { _all: 1 } },
							{ statusOptionId: null, _count: { _all: 2 } },
						];
					case "merchandiserId":
						return [
							{ merchandiserId: "merchandiser", _count: { _all: 1 } },
							{ merchandiserId: null, _count: { _all: 2 } },
						];
					default:
						return [
							{
								currency: "USD",
								_sum: { totalAmount: new Prisma.Decimal("1250.50") },
							},
						];
				}
			}),
		},
		deal: {
			groupBy: record("deal", "groupBy", () => [{ ownerId: "owner" }]),
		},
		company: {
			groupBy: record("company", "groupBy", () => []),
		},
	} as unknown as Db;
	return { db, calls };
}

test("order list returns orders with their customer, owner, facets and totals", async () => {
	const { db } = database();
	const service = new DealsService(db, null as never, null as never);
	const result = await service.orderList(orderListInput.parse({}));
	expect(result.total).toBe(1);
	expect(result.rows[0]).toMatchObject({
		orderNumber: "SO-1",
		orderName: "Ocean freight Q4",
		totalCents: 125050,
		itemCount: 2,
		createdAt: "2026-10-01T00:00:00.000Z",
		deal: { id: "deal", name: "Deal", inquiryNo: "00001" },
		company: { name: "Acme", poolState: "PUBLIC" },
		owner: { id: "owner" },
		merchandiser: { id: "merchandiser", name: "Merchandiser" },
		statusOption: { id: "option-confirmed", name: "已收定金" },
	});
	expect(result.facetCounts).toEqual({
		status: { "option-confirmed": 1 },
		owner: { owner: 1 },
		merchandiser: { merchandiser: 1, unassigned: 2 },
	});
	expect(result.totals).toEqual([{ currency: "USD", valueCents: 125050 }]);
	expect(result.summary).toEqual([
		{
			currency: "USD",
			totalCents: 125050,
			receivedCents: 0,
			outstandingCents: 125050,
		},
	]);
	expect(result.summaryCny).toEqual({
		totalCents: 875350,
		receivedCents: 100000,
		outstandingCents: 775350,
		productTotalCents: 875350,
		additionCostCents: 0,
		unconvertedCount: 0,
	});
});

test("order list keeps the private-only boundary outside a widened context", async () => {
	const { db, calls } = database();
	const service = new DealsService(db, null as never, null as never);
	await service.orderList(orderListInput.parse({}));
	const where = (method: string) =>
		JSON.stringify(
			calls.find(
				(call) => call.model === "salesOrder" && call.method === method,
			)?.args,
		);
	expect(where("findMany")).toContain('"PRIVATE"');
	calls.length = 0;
	await withAccess(
		{ userId: "actor", grants: [], scopes: {}, publicPoolDealReads: true },
		() => service.orderList(orderListInput.parse({})),
	);
	expect(where("findMany")).not.toContain('"PRIVATE"');
});

test("order list filters by phase, status option and owner", async () => {
	const { db, calls } = database();
	const service = new DealsService(db, null as never, null as never);
	await service.orderList(
		orderListInput.parse({ status: "SHIPPED", owner: "owner" }),
	);
	const filtered = JSON.stringify(
		calls.find((call) => call.method === "findMany")?.args,
	);
	expect(filtered).toContain('"status":"SHIPPED"');
	expect(filtered).toContain('"ownerId":"owner"');
	calls.length = 0;
	await service.orderList(orderListInput.parse({ status: "option-confirmed" }));
	expect(
		JSON.stringify(calls.find((call) => call.method === "findMany")?.args),
	).toContain('"statusOptionId":"option-confirmed"');
});

test.each([
	["merchandiser", "merchandiser"],
	["unassigned", null],
])(
	"order list filters rows, count and totals by merchandiser %s",
	async (value, merchandiserId) => {
		const { db, calls } = database();
		const service = new DealsService(db, null as never, null as never);
		await service.orderList(orderListInput.parse({ merchandiser: value }));
		const rows = calls.filter(
			(call) => call.model === "salesOrder" && call.method === "findMany",
		);
		const count = calls.find(
			(call) => call.model === "salesOrder" && call.method === "count",
		);
		const totals = calls.find(
			(call) =>
				call.model === "salesOrder" &&
				call.method === "groupBy" &&
				(call.args as { by: string[] }).by[0] === "currency",
		);
		expect(rows).toHaveLength(3);
		for (const call of [...rows, count, totals]) {
			expect(call?.args).toMatchObject({ where: { merchandiserId } });
		}
	},
);

test("order list filters by customer, order number, order name and order date", async () => {
	const { db, calls } = database();
	const service = new DealsService(db, null as never, null as never);
	await service.orderList(
		orderListInput.parse({
			customerName: "Acme",
			customerShortName: "AC",
			orderNumber: "SO-1",
			orderName: "Deal",
			orderDate: "2026-10-01",
		}),
	);
	const filtered = JSON.stringify(
		calls.find(
			(call) => call.model === "salesOrder" && call.method === "findMany",
		)?.args,
	);
	expect(filtered).toContain('"name":{"contains":"Acme"');
	expect(filtered).toContain('"shortName":{"contains":"AC"');
	expect(filtered).toContain('"orderNumber":{"contains":"SO-1"');
	expect(filtered).toContain('"orderName":{"contains":"Deal"');
	expect(filtered).toContain('"name":{"contains":"Deal"');
	expect(filtered).toContain('"orderDate":{"gte":"2026-10-01T00:00:00.000Z"');
	expect(filtered).toContain('"lt":"2026-10-02T00:00:00.000Z"');
	calls.length = 0;
	await service.orderList(orderListInput.parse({ orderDate: "not-a-date" }));
	expect(
		JSON.stringify(calls.find((call) => call.method === "findMany")?.args),
	).not.toContain("orderDate");
});
