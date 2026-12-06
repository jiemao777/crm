import { beforeAll, expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CompaniesService } from "../src/companies/companies.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { DealsService } from "../src/deals/deals.service";
import { exchangeRateDay } from "../src/deals/order-exchange-rate";
import {
	QuotationFxAlertService,
	quotationFxTaskId,
} from "../src/quotations/quotation-fx-alert.service";
import { shanghaiDay } from "../src/quotations/quotation-rate";
import {
	convertCustomerQuotationInput,
	quotationList,
	revisionInput,
} from "../src/quotations/quotations.contracts";
import { QuotationsService } from "../src/quotations/quotations.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	!(
		target.hostname === "127.0.0.1" &&
		/^\/quotation_isolated_test_[a-f0-9]{32}$/.test(target.pathname) &&
		target.pathname.slice(1) === process.env.OWNED_TEST_DATABASE
	)
)
	requireOwnedMailDatabase();
const scoped = accessDatabase(db);
const quotes = new QuotationsService(scoped);
const access = new AccessService(db);
const orders = new DealsService(scoped, new ActivityStampService(scoped), {
	inquiryChanged: async () => {},
} as never);
const run = async <T>(
	user: string,
	path: string,
	mutation: boolean,
	fn: () => Promise<T>,
) => withAccess(await access.requestContext(user, path, mutation), fn);
const input = revisionInput.parse({
	parentQuotationId: "historical",
	expectedRowVersion: 1,
	currency: "USD",
	exchangeRate: "700.0000",
	incoterm: "FOB",
	originPort: null,
	destinationPort: null,
	validUntil: null,
	items: [
		{
			id: "line",
			productName: "Bottle",
			sku: "S-1",
			specification: "180 ml",
			quantity: "40",
			unit: "pcs",
			unitPrice: "3.25",
		},
	],
});

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Test",
			slug: "test",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessTeam.create({ data: { id: "team", name: "Team" } });
	for (const [id, scope] of [
		["seller", "own"],
		["manager", "managed_department_tree"],
		["shared", "own"],
		["outsider", "own"],
		["admin", "all"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.invalid` },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				role: id === "admin" ? "owner" : "member",
				organizationId: WORKSPACE_ID,
				createdAt: new Date(),
			},
		});
		await db.accessRole.create({
			data: {
				id,
				name: id,
				grants: [
					{ resource: "company", action: "read", scope },
					{ resource: "company", action: "update", scope },
					...(id === "seller"
						? [{ resource: "sales_order", action: "read", scope: "own" }]
						: []),
				],
			},
		});
		await db.accessMember.create({
			data: {
				userId: id,
				roleIds: [id],
				teamIds: id === "seller" ? ["team"] : [],
				managedTeamIds: id === "manager" ? ["team"] : [],
			},
		});
	}
	for (const [id, poolState] of [
		["private", "PRIVATE"],
		["pool", "PUBLIC"],
		["keep", "PRIVATE"],
	] as const)
		await db.company.create({
			data: {
				id,
				name: id,
				ownerId: poolState === "PUBLIC" ? null : "seller",
				poolEnteredAt: poolState === "PUBLIC" ? new Date() : null,
				poolState,
			},
		});
	await db.customerResourceShare.create({
		data: {
			companyId: "private",
			kind: "ORDERS",
			recipientId: "shared",
			grantedById: "seller",
		},
	});
	await db.quotation.create({
		data: {
			id: "historical",
			rootQuotationId: "historical",
			companyId: "private",
			quoteNumber: "QT-1",
			sourceType: "EXCEL",
			total: 90,
			subtotal: 90,
			version: 1,
			items: {
				create: {
					id: "line",
					sku: "S-1",
					productName: "Bottle",
					quantity: 40,
					unitPrice: 2.25,
					lineTotal: 90,
				},
			},
		},
	});
	await db.quotation.create({
		data: {
			id: "publicQuote",
			companyId: "pool",
			quoteNumber: "QT-P",
			version: 1,
		},
	});
});

test("私海、部门经理、共享交易、公海按客户范围读取，共享与公海只读", async () => {
	for (const [user, expected] of [
		["seller", ["QT-1"]],
		["manager", ["QT-1"]],
		["shared", ["QT-1"]],
		["outsider", []],
		["admin", ["QT-1", "QT-P"]],
	] as const) {
		const listed = await run(user, "quotations.list", false, () =>
			quotes.list(quotationList.parse({})),
		);
		expect(listed.rows.map((row) => row.quoteNumber).sort()).toEqual([
			...expected,
		]);
		const rows = await run(user, "quotations.lookupItems", false, () =>
			quotes.lookupItems({ q: "S-1", limit: 10 }),
		);
		expect(rows.length).toBe(user === "outsider" ? 0 : 1);
	}
	const shared = await run("shared", "quotations.detail", false, () =>
		quotes.detail("historical", "shared"),
	);
	expect(shared.canRevise).toBe(false);
	await expect(
		run("shared", "quotations.createRevision", true, () =>
			quotes.createRevision("shared", input),
		),
	).rejects.toThrow();
	await expect(
		run("admin", "quotations.createRevision", true, () =>
			quotes.createRevision("admin", {
				...input,
				parentQuotationId: "publicQuote",
			}),
		),
	).rejects.toThrow();
});
test("并发改价仅一个成功，差异和版本链持久化，原单金额不变", async () => {
	const save = () =>
		run("manager", "quotations.createRevision", true, () =>
			quotes.createRevision("manager", input),
		);
	const results = await Promise.allSettled([save(), save()]);
	expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
	expect(
		results.find((row) => row.status === "rejected")?.reason,
	).toBeInstanceOf(ConflictException);
	const row = await db.quotation.findFirstOrThrow({
		where: { parentQuotationId: "historical" },
		include: { items: true },
	});
	expect(row.total.toString()).toBe("130");
	expect(
		(
			await db.quotation.findUniqueOrThrow({ where: { id: "historical" } })
		).total.toString(),
	).toBe("90");
	expect(row.version).toBe(2);
	expect(row.items[0]?.previousSnapshot).toMatchObject({ unitPrice: "2.25" });
	expect(row.revisionDiff).toMatchObject({
		items: [{ action: "update", id: "line" }],
	});
	expect((await quotes.detail("historical", "seller")).versions).toHaveLength(
		2,
	);
});
test("旧版转单接口保持商机流程，删除商机后保留报价", async () => {
	await expect(
		orders.convertQuotationToOrder("historical", "seller"),
	).rejects.toBeInstanceOf(BadRequestException);
	await db.deal.create({
		data: {
			id: "deal",
			name: "Inquiry",
			ownerId: "seller",
			companyId: "private",
		},
	});
	const linked = await orders.createQuotation(
		{
			dealId: "deal",
			items: [{ productName: "Bottle", quantity: 2, unitPriceCents: 350 }],
		},
		"seller",
	);
	expect(
		(await orders.convertQuotationToOrder(linked.id, "seller")).created,
	).toBe(true);
	await db.deal.delete({ where: { id: "deal" } });
	expect(
		await db.quotation.findUnique({ where: { id: linked.id } }),
	).toMatchObject({ dealId: null, companyId: "private" });
});
test("复核版按原价创建订单。同链并发仅创建一张，取消后可从另一版重开", async () => {
	const convert = (user: string, id: string, rowVersion: number) =>
		run(user, "quotations.convertToOrder", true, () =>
			orders.convertCustomerQuotationToOrder(
				convertCustomerQuotationInput.parse({
					id,
					expectedRowVersion: rowVersion,
					confirmedCustomerAcceptance: true,
				}),
				user,
			),
		);
	const version2 = await db.quotation.findFirstOrThrow({
		where: { parentQuotationId: "historical" },
		include: { items: true },
	});
	const originalItem = input.items[0];
	const version2Item = version2.items[0];
	if (!originalItem || !version2Item) throw new Error("报价版本缺少测试商品");
	const version3 = await run("seller", "quotations.createRevision", true, () =>
		quotes.createRevision("seller", {
			...input,
			parentQuotationId: version2.id,
			items: [
				{ ...originalItem, id: version2Item.id },
				{
					productName: "Cap",
					sku: "S-2",
					specification: "Metal",
					quantity: "3.125",
					unit: "pcs",
					unitPrice: "0.625001",
				},
			],
		}),
	);
	const now = new Date();
	const rateDays = [...new Set([exchangeRateDay(now), shanghaiDay(now)])];
	await db.orderExchangeRate.createMany({
		data: rateDays.map((day) => ({
			currency: "USD",
			effectiveDate: new Date(day),
			rate: "660",
		})),
	});
	const fx = new QuotationFxAlertService(db);
	const fxTask = () =>
		db.activity.findUniqueOrThrow({
			where: { id: quotationFxTaskId(version3.id, "seller") },
		});
	const previous = await run("seller", "quotations.detail", false, () =>
		quotes.detail(version2.id, "seller"),
	);
	expect(previous.conversion).toMatchObject({
		canConvert: true,
		isOlderVersion: true,
		appreciation: "5.71",
	});
	await fx.scan(now);
	expect((await fxTask()).completedAt).toBeNull();
	const source = await run("seller", "quotations.detail", false, () =>
		quotes.detail("historical", "seller"),
	);
	expect(source.conversion).toMatchObject({
		canConvert: false,
		needsRevision: true,
	});
	await expect(
		convert("seller", "historical", source.rowVersion),
	).rejects.toThrow("请复核历史报价并另存新版后转单");
	await expect(convert("seller", version2.id, 1)).rejects.toBeInstanceOf(
		ConflictException,
	);
	await expect(convert("shared", version3.id, 1)).rejects.toThrow();
	await expect(convert("admin", "publicQuote", 1)).rejects.toThrow();

	const chosen = await Promise.all([
		convert("seller", version2.id, 2),
		convert("seller", version3.id, 1),
		convert("seller", version3.id, 1),
	]);
	expect(chosen.filter((result) => result.created)).toHaveLength(1);
	const first = chosen[0]?.order;
	if (!first) throw new Error("创建者应可读取订单");
	expect(chosen.every((result) => result.order?.id === first.id)).toBe(true);
	const order = await db.salesOrder.findUniqueOrThrow({
		where: { id: first.id },
		include: { items: { orderBy: { position: "asc" } } },
	});
	expect(order).toMatchObject({
		companyId: "private",
		dealId: null,
		status: "DRAFT",
		approvalState: "DRAFT",
		sourceQuotationRootId: "historical",
		currency: "USD",
		incoterm: "FOB",
		performanceOwnerId: "seller",
	});
	expect(order.totalAmount.toFixed(2)).toBe(
		first.version === 2 ? "130.00" : "131.95",
	);
	expect(order.exchangeRate?.toString()).toBe("660");
	expect(order.items[0]?.sku).toBe("S-1");
	expect(order.items[0]?.specification).toBe("180 ml");
	if (first.version === 3) {
		expect(order.items[1]?.sku).toBe("S-2");
		expect(order.items[1]?.unitPrice.toString()).toBe("0.625001");
	}
	const details = await run("seller", "deals.order", false, () =>
		orders.order(order.id, "seller"),
	);
	expect(details?.sourceQuotation).toMatchObject({
		id: order.quotationId,
		quoteNumber: order.sourceQuotationNumber,
		version: order.sourceQuotationVersion,
	});
	const shared = await run("shared", "quotations.detail", false, () =>
		quotes.detail(version3.id, "shared"),
	);
	expect(shared.conversion?.order).toBeNull();
	await fx.scan(now);
	expect((await fxTask()).completedAt).not.toBeNull();
	await run("seller", "deals.updateOrder", true, () =>
		orders.updateOrder(order.id, { status: "CANCELLED" }, "seller"),
	);
	await fx.scan(now);
	expect((await fxTask()).completedAt).toBeNull();
	const next = first.version === 2 ? version3 : version2;
	const restarted = await convert(
		"seller",
		next.id,
		first.version === 2 ? 1 : 2,
	);
	expect(restarted.created).toBe(true);
	expect(restarted.order?.id).not.toBe(order.id);
	expect(
		await db.salesOrder.count({
			where: {
				sourceQuotationRootId: "historical",
				status: { not: "CANCELLED" },
			},
		}),
	).toBe(1);
});
test("旧版 API 不带客户字段写入商机报价时由数据库补齐客户和版本链", async () => {
	await db.deal.create({
		data: {
			id: "legacyDeal",
			name: "Legacy inquiry",
			ownerId: "seller",
			companyId: "keep",
		},
	});
	await db.$executeRaw`INSERT INTO quotation (id, "quoteNumber", "dealId", version, "updatedAt") VALUES ('legacyQuote', 'QT-L', 'legacyDeal', 1, now())`;
	expect(
		await db.quotation.findUniqueOrThrow({ where: { id: "legacyQuote" } }),
	).toMatchObject({
		companyId: "keep",
		dealId: "legacyDeal",
		rootQuotationId: "legacyQuote",
		rowVersion: 1,
		sourceType: "CRM",
	});
	await db.$executeRaw`INSERT INTO quotation (id, "quoteNumber", "companyId", "dealId", "rootQuotationId", version, "updatedAt") VALUES ('explicitQuote', 'QT-E', 'private', 'legacyDeal', 'legacyQuote', 2, now())`;
	expect(
		await db.quotation.findUniqueOrThrow({ where: { id: "explicitQuote" } }),
	).toMatchObject({ companyId: "private", rootQuotationId: "legacyQuote" });
	await expect(
		(async () =>
			db.$executeRaw`INSERT INTO quotation (id, "quoteNumber", version, "updatedAt") VALUES ('orphanQuote', 'QT-O', 1, now())`)(),
	).rejects.toThrow(/companyId/);
	await db.quotation.deleteMany({
		where: { id: { in: ["legacyQuote", "explicitQuote"] } },
	});
	await db.deal.delete({ where: { id: "legacyDeal" } });
});
test("客户合并转移历史报价和版本，回收后拒绝改价", async () => {
	const companies = new CompaniesService(
		scoped,
		null as never,
		null as never,
		null as never,
		null as never,
		null as never,
	);
	await run("admin", "companies.merge", true, () =>
		companies.merge("keep", "private", "admin"),
	);
	expect(await db.quotation.count({ where: { companyId: "private" } })).toBe(0);
	expect(
		(await db.quotation.findFirstOrThrow({ where: { id: "historical" } }))
			.companyId,
	).toBe("keep");
	await db.customerRecycleEntry.create({
		data: { companyId: "keep", deletedById: "admin" },
	});
	await expect(
		run("admin", "quotations.createRevision", true, () =>
			quotes.createRevision("admin", { ...input, expectedRowVersion: 2 }),
		),
	).rejects.toThrow();
});
