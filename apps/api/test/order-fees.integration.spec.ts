import { beforeAll, expect, spyOn, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	orderCreateInput,
	orderListInput,
	orderUpdateArgs,
} from "../src/deals/deals.contracts";
import { DealsService } from "../src/deals/deals.service";
import { OrderFeeItemsService } from "../src/deals/order-fee-items.service";
import {
	orderFeeCreateRows,
	orderFeeItemSaveInput,
} from "../src/deals/order-fees.contracts";
import { salesOrderDocumentSnapshot } from "../src/deals/sales-order-document-snapshot";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const admin = "owned-fees-admin";
const member = "owned-fees-member";
const other = "owned-fees-other";
const companyId = "owned-fees-buyer";
const dealId = "owned-fees-deal";
const agent = new AgentTriggerService(db);
spyOn(agent, "inquiryChanged").mockResolvedValue(undefined);
const deals = new DealsService(db, new ActivityStampService(db), agent);
const catalog = new OrderFeeItemsService(db);

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Fee test",
			slug: "fee-test",
			createdAt: new Date(),
		},
	});
	for (const [userId, role] of [
		[admin, "admin"],
		[member, "member"],
		[other, "member"],
	] as const) {
		await db.user.create({
			data: { id: userId, email: `${userId}@example.test`, name: userId },
		});
		await db.member.create({
			data: {
				id: userId,
				userId,
				organizationId: WORKSPACE_ID,
				role,
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId } });
	}
	await db.company.create({
		data: { id: companyId, name: "Owned fee buyer", ownerId: member },
	});
	await db.deal.create({
		data: { id: dealId, companyId, name: "Owned fee inquiry", ownerId: member },
	});
});

function addItem(name: string) {
	return catalog.save(
		admin,
		orderFeeItemSaveInput.parse({
			name,
			description: "Test fee",
			version: 0,
			active: true,
		}),
	);
}

function fee(item: { id: string; version: number }, amount: string) {
	return { feeItemId: item.id, expectedFeeItemVersion: item.version, amount };
}

function createOrder(
	currency: string,
	fees: ReturnType<typeof fee>[],
	name?: string,
	rate?: number | null,
) {
	return deals.createOrder(
		orderCreateInput.parse({
			dealId,
			currency,
			exchangeRate: rate,
			orderName: name,
			fees,
			items: [{ description: "Test goods", quantity: 2, unitPrice: 50 }],
		}),
		member,
	);
}

test("creates customer orders with an optional opportunity and keeps them usable", async () => {
	const input = {
		companyId,
		orderName: "Direct customer order",
		currency: "CNY",
		items: [{ description: "Test goods", quantity: 2, unitPrice: 50 }],
	};
	const direct = await deals.createOrder(orderCreateInput.parse(input), member);
	const linked = await deals.createOrder(
		orderCreateInput.parse({ ...input, dealId }),
		member,
	);
	const otherCustomer = await db.company.create({
		data: { name: "Different buyer", ownerId: member },
	});
	try {
		await expect(
			deals.createOrder(
				orderCreateInput.parse({
					...input,
					companyId: otherCustomer.id,
					dealId,
				}),
				member,
			),
		).rejects.toThrow("所选商机不属于该客户");
		await expect(
			deals.createOrder(orderCreateInput.parse(input), other),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await deals.order(direct.id, member)).toMatchObject({
			deal: null,
			company: { id: companyId },
			owner: { id: member },
			canEdit: true,
		});
		expect(
			(await deals.directOrders(companyId)).map((order) => order.id),
		).toContain(direct.id);
		expect((await deals.orders(dealId)).map((order) => order.id)).not.toContain(
			direct.id,
		);
		expect(await deals.order(linked.id, member)).toMatchObject({
			deal: { id: dealId },
		});
		const list = await deals.orderList(
			orderListInput.parse({ q: direct.orderNumber, owner: member }),
		);
		expect(list.rows).toMatchObject([{ id: direct.id, deal: null }]);
		await expect(
			deals.createPayment(
				{ orderId: direct.id, amountCents: 100, kind: "DEPOSIT" },
				member,
			),
		).rejects.toThrow("审批");
		await db.salesOrder.update({
			where: { id: direct.id },
			data: { approvalState: "APPROVED" },
		});
		const payment = await deals.createPayment(
			{ orderId: direct.id, amountCents: 100, kind: "DEPOSIT" },
			member,
		);
		await deals.updatePayment(payment.id, { notes: "Deposit" }, member);
		expect(await deals.order(direct.id, member)).toMatchObject({
			payments: [{ id: payment.id, notes: "Deposit" }],
		});
		expect(
			(await salesOrderDocumentSnapshot(db, member, direct.id)).snapshot,
		).toMatchObject({
			dealId: null,
			customer: { id: companyId },
		});
	} finally {
		await db.salesOrder.deleteMany({
			where: { id: { in: [direct.id, linked.id] } },
		});
		await db.company.delete({ where: { id: otherCustomer.id } });
	}
});

test("catalog has versioned admin writes, member reads and active choices", async () => {
	const item = await addItem("Handling");
	expect(await catalog.list(member, 1)).toMatchObject({
		canManage: false,
		rows: [item],
	});
	expect(await catalog.list(admin, 1)).toMatchObject({ canManage: true });
	await expect(catalog.list("not-a-member", 1)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(
		catalog.save(member, { ...item, description: "", active: false }),
	).rejects.toBeInstanceOf(ForbiddenException);
	await expect(addItem("ＨＡＮＤＬＩＮＧ")).rejects.toBeInstanceOf(
		ConflictException,
	);
	const update = { ...item, description: "Revised", active: false };
	const attempted = await Promise.allSettled([
		catalog.save(admin, update),
		catalog.save(admin, update),
	]);
	expect(attempted.filter(({ status }) => status === "fulfilled")).toHaveLength(
		1,
	);
	expect(
		attempted.find((result) => result.status === "rejected")?.reason,
	).toBeInstanceOf(ConflictException);
	expect(await catalog.options(member)).toEqual([]);
	expect(await db.accessAudit.count({ where: { targetId: item.id } })).toBe(2);
});

test("new fees are validated and rolled up in order currency without changing order, PI or collection totals", async () => {
	const item = await addItem("Export handling");
	for (const amount of ["-0.01", "1.001", "1e3", "1000000000000", "NaN"]) {
		expect(orderFeeCreateRows.safeParse([fee(item, amount)]).success).toBe(
			false,
		);
	}
	await expect(
		createOrder(
			"USD",
			[fee(item, "999999999999.99"), fee(item, "0.01")],
			undefined,
			700,
		),
	).rejects.toBeInstanceOf(BadRequestException);
	const order = await createOrder(
		"USD",
		[fee(item, "10.00"), fee(item, "2.35"), fee(item, "0.00")],
		"usd-fee-summary",
		700,
	);
	expect(await deals.order(order.id, member)).toMatchObject({
		feeVersion: 1,
		additionCostAmount: "12.35",
		totalCents: 10000,
		fees: [
			{ name: item.name, amount: "10.00" },
			{ amount: "2.35" },
			{ amount: "0.00" },
		],
	});
	await db.salesOrder.update({
		where: { id: order.id },
		data: { approvalState: "APPROVED" },
	});
	expect(
		(await salesOrderDocumentSnapshot(db, member, order.id)).snapshot.order
			.totalAmount,
	).toBe("100.00");
	expect(
		(
			await deals.orderList(
				orderListInput.parse({ orderName: "usd-fee-summary" }),
			)
		).summaryCny,
	).toMatchObject({
		totalCents: 70000,
		outstandingCents: 70000,
		receivedCents: 0,
		additionCostCents: 8645,
	});
	const unconverted = await createOrder(
		"JPY",
		[fee(item, "3")],
		"no-rate-fee-summary",
		null,
	);
	expect(await deals.order(unconverted.id, member)).toMatchObject({
		cny: null,
		additionCostAmount: "3.00",
	});
	expect(
		(
			await deals.orderList(
				orderListInput.parse({ orderName: "no-rate-fee-summary" }),
			)
		).summaryCny,
	).toMatchObject({ totalCents: 0, additionCostCents: 0, unconvertedCount: 1 });
});

test("historical negative rows survive edits, while saved names and disabled items remain historical", async () => {
	const item = await addItem("Historical add-on");
	const order = await db.salesOrder.create({
		data: {
			companyId,
			dealId,
			orderNumber: "FEE-LEGACY",
			currency: "CNY",
			totalAmount: 100,
			additionCostAmount: "-3.25",
			fees: {
				create: {
					id: "legacy:test",
					name: "历史附加费用",
					amount: "-3.25",
					position: 0,
					legacy: true,
				},
			},
		},
	});
	const save = (
		version: number,
		rows: NonNullable<
			ReturnType<typeof orderUpdateArgs.parse>["data"]["fees"]
		>["rows"],
	) =>
		deals.updateOrder(
			order.id,
			{ fees: { currency: "CNY", version, rows } },
			member,
		);
	expect(
		orderUpdateArgs.safeParse({
			id: order.id,
			data: {
				fees: {
					currency: "CNY",
					version: 0,
					rows: [{ id: "legacy:test", amount: "-3.26" }],
				},
			},
		}).success,
	).toBe(false);
	await save(0, [{ id: "legacy:test" }, fee(item, "10.00")]);
	const withFee = await deals.order(order.id, member);
	const saved = withFee?.fees[1];
	expect(withFee).toMatchObject({
		additionCostAmount: "6.75",
		totalCents: 10000,
		fees: [
			{ legacy: true, amount: "-3.25" },
			{ name: item.name, amount: "10.00" },
		],
	});
	expect(saved).toBeDefined();
	const disabled = await catalog.save(admin, {
		...item,
		name: "Renamed",
		description: "",
		active: false,
	});
	await expect(
		save(1, [{ id: "legacy:test" }, fee(item, "1")]),
	).rejects.toBeInstanceOf(ConflictException);
	await expect(
		save(1, [{ id: "legacy:test" }, fee(disabled, "1")]),
	).rejects.toBeInstanceOf(ConflictException);
	await save(1, [
		{ id: "legacy:test" },
		{ id: saved?.id ?? "", amount: "2.00" },
	]);
	expect(await deals.order(order.id, member)).toMatchObject({
		feeVersion: 2,
		additionCostAmount: "-1.25",
		fees: [
			{ amount: "-3.25" },
			{ id: saved?.id, name: item.name, amount: "2.00" },
		],
	});
	await save(2, []);
	expect(await deals.order(order.id, member)).toMatchObject({
		feeVersion: 3,
		additionCostAmount: null,
		totalCents: 10000,
		fees: [],
	});
});

test("an unsuccessful edit leaves fees and other changes unchanged, and concurrent writes admit one version", async () => {
	const item = await addItem("Concurrent fee");
	const order = await createOrder("CNY", [fee(item, "1.00")]);
	const draft = { currency: "CNY", version: 1, rows: [fee(item, "2.00")] };
	await expect(
		deals.updateOrder(order.id, { fees: draft }, other),
	).rejects.toBeInstanceOf(ForbiddenException);
	await expect(
		deals.updateOrder(
			order.id,
			{
				notes: "should roll back",
				fees: { ...draft, rows: [{ id: "different-order-fee" }] },
			},
			member,
		),
	).rejects.toBeInstanceOf(BadRequestException);
	await expect(
		deals.updateOrder(
			order.id,
			{ fees: { ...draft, currency: "USD" } },
			member,
		),
	).rejects.toBeInstanceOf(ConflictException);
	expect(await deals.order(order.id, member)).toMatchObject({
		feeVersion: 1,
		notes: null,
		additionCostAmount: "1.00",
	});
	const attempted = await Promise.allSettled(
		["2.00", "3.00"].map((amount) =>
			deals.updateOrder(
				order.id,
				{ fees: { ...draft, rows: [fee(item, amount)] } },
				member,
			),
		),
	);
	expect(attempted.filter(({ status }) => status === "fulfilled")).toHaveLength(
		1,
	);
	expect(
		attempted.find((result) => result.status === "rejected")?.reason,
	).toBeInstanceOf(ConflictException);
	const stored = await db.salesOrder.findUniqueOrThrow({
		where: { id: order.id },
		include: { fees: true },
	});
	expect(stored.feeVersion).toBe(2);
	expect(stored.fees).toHaveLength(1);
	expect(stored.fees[0]?.amount.toFixed(2)).toBe(
		stored.additionCostAmount?.toFixed(2),
	);
	await db.company.update({
		where: { id: companyId },
		data: { poolState: "PUBLIC", ownerId: null, poolEnteredAt: new Date() },
	});
	try {
		await expect(
			deals.updateOrder(order.id, { fees: { ...draft, version: 2 } }, admin),
		).rejects.toBeInstanceOf(NotFoundException);
	} finally {
		await db.company.update({
			where: { id: companyId },
			data: { poolState: "PRIVATE", ownerId: member, poolEnteredAt: null },
		});
	}
	await db.customerRecycleEntry.create({
		data: { companyId, deletedById: admin },
	});
	try {
		await expect(
			deals.updateOrder(order.id, { fees: { ...draft, version: 2 } }, member),
		).rejects.toThrow(/回收箱/);
	} finally {
		await db.customerRecycleEntry.delete({ where: { companyId } });
	}
});
