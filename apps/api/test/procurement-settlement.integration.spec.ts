import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { AccessAccountsService } from "../src/access/access-accounts.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { customerDeletionLinkedInventory } from "../src/companies/customer-deletion-impact";
import {
	payablesInput,
	profitInput,
	receivablesInput,
} from "../src/finance/finance.contracts";
import { FinanceService } from "../src/finance/finance.service";
import { paymentRequestSaveInput } from "../src/payment-requests/payment-requests.contracts";
import { PaymentRequestsService } from "../src/payment-requests/payment-requests.service";
import {
	purchaseOrderListInput,
	purchaseOrderSaveInput,
} from "../src/purchase-orders/purchase-orders.contracts";
import { PurchaseOrdersService } from "../src/purchase-orders/purchase-orders.service";
import {
	receiptCreateInput,
	receiptListInput,
} from "../src/receipts/receipts.contracts";
import { ReceiptsService } from "../src/receipts/receipts.service";
import { SearchService } from "../src/search/search.service";
import { shipmentSaveInput } from "../src/shipments/shipments.contracts";
import { ShipmentsService } from "../src/shipments/shipments.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/crm_procurement_test")
	requireOwnedMailDatabase();

const suffix = randomUUID();
const buyer = `buyer-${suffix}`;
const accountant = `finance-${suffix}`;
const supplier = `supplier-${suffix}`;
const access = new AccessService(db);
const purchases = new PurchaseOrdersService(db, access);
const payments = new PaymentRequestsService(db, access);
const finance = new FinanceService(db, access);
const date = "2026-11-28";
const ownContract = `SC1${suffix}`;
const otherContract = `SC2${suffix}`;
const ownLine = `line-a-${suffix}`;
const otherLine = `line-b-${suffix}`;
let purchaseId: string;
const paymentInput = (
	currency: string,
	amount: string,
	purchaseAmount?: string,
) =>
	paymentRequestSaveInput.parse({
		kind: "INVOICE",
		purchaseOrderId: purchaseId,
		currency,
		amount,
		purchaseAmount,
		applyDate: date,
	});
const report = async () =>
	(
		await finance.payables(
			accountant,
			payablesInput.parse({ supplierId: supplier }),
		)
	).rows.find((row) => row.id === purchaseId);

let previousPolicyEnabled: boolean | undefined;
beforeAll(async () => {
	previousPolicyEnabled = (
		await db.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
			select: { enabled: true },
		})
	)?.enabled;
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			slug: "procurement-test",
			name: "Test",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		update: { enabled: true },
		create: { id: WORKSPACE_ID, enabled: true },
	});
	for (const id of [buyer, accountant]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === accountant ? "admin" : "member",
				createdAt: new Date(),
			},
		});
	}
	const grants = [
		...["purchase_order", "payment_request"].flatMap((resource) =>
			["read", "create", "update"].map((action) => ({
				resource,
				action,
				scope: "own",
			})),
		),
		{ resource: "supplier", action: "read", scope: "all" },
		{ resource: "sales_order", action: "read", scope: "own" },
		{ resource: "company", action: "read", scope: "all" },
	];
	await db.accessRole.create({ data: { id: buyer, name: buyer, grants } });
	await db.accessMember.create({ data: { userId: buyer, roleIds: [buyer] } });
	await db.supplier.create({
		data: {
			id: supplier,
			name: supplier,
			code: supplier,
			normalizedCode: supplier,
		},
	});
	const po = await purchases.save(
		buyer,
		purchaseOrderSaveInput.parse({
			supplierId: supplier,
			currency: "USD",
			exchangeRate: "700",
			orderDate: date,
			items: [
				{
					productName: "item",
					quantity: "1",
					unitPrice: "100",
					currency: "USD",
				},
			],
		}),
	);
	purchaseId = po.id;
	await db.purchaseOrder.update({
		where: { id: po.id },
		data: {
			status: "APPROVED",
			submittedById: buyer,
			submittedAt: new Date(),
			approverId: accountant,
			approvedById: accountant,
			approvedAt: new Date(),
		},
	});
	for (const [owner, contract, line] of [
		[buyer, ownContract, ownLine],
		[accountant, otherContract, otherLine],
	] as const) {
		const company = await db.company.create({
			data: { name: contract, ownerId: owner },
		});
		await db.salesOrder.create({
			data: {
				companyId: company.id,
				orderNumber: contract,
				orderName: contract,
				totalAmount: 100,
				status: "CONFIRMED",
				approvalState: "APPROVED",
				items: {
					create: {
						id: line,
						description: contract,
						quantity: 1,
						unitPrice: 100,
						totalPrice: 100,
					},
				},
			},
		});
	}
});

afterAll(async () => {
	const company = { name: { in: [ownContract, otherContract] } };
	const members = {
		in: [buyer, accountant, `limited-${suffix}`, `approver-${suffix}`],
	};
	await db.$transaction(async (tx) => {
		await tx.receiptAllocation.deleteMany({ where: { receipt: { company } } });
		await tx.receipt.deleteMany({ where: { company } });
		await tx.shipment.deleteMany({ where: { trackingNo: suffix } });
		await tx.supplierPayment.deleteMany({
			where: { paymentRequest: { ownerId: buyer } },
		});
		await tx.paymentRequest.deleteMany({ where: { ownerId: buyer } });
		await tx.purchaseOrder.deleteMany({
			where: {
				OR: [
					{ supplierId: supplier },
					{ legacySourceId: { endsWith: suffix } },
				],
			},
		});
		await tx.company.deleteMany({ where: company });
		await tx.fundAccount.deleteMany({ where: { normalizedName: suffix } });
		await tx.supplier.deleteMany({ where: { id: supplier } });
		await tx.logisticsCompany.deleteMany({
			where: { normalizedCode: { endsWith: suffix } },
		});
		await tx.accessAudit.deleteMany({ where: { actorId: members } });
		await tx.accessMember.deleteMany({ where: { userId: members } });
		await tx.accessRole.deleteMany({
			where: { id: { in: [buyer, `own-${suffix}`] } },
		});
		await tx.member.deleteMany({ where: { userId: members } });
		await tx.user.deleteMany({ where: { id: members } });
		if (!previousPolicyEnabled)
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { enabled: false },
			});
	});
});

test("跨币种与同币种请款共享采购额度，部分付款、付清和作废使用同一抵扣金额", async () => {
	const foreign = await payments.save(buyer, paymentInput("EUR", "80", "100"));
	const edited = await payments.save(buyer, {
		...paymentInput("EUR", "80"),
		id: foreign.id,
		version: foreign.version,
	});
	expect(
		(
			await db.paymentRequest.findUniqueOrThrow({ where: { id: edited.id } })
		).purchaseAmount?.toString(),
	).toBe("100");
	await payments.transition(buyer, {
		id: edited.id,
		version: edited.version,
		action: "cancel",
	});
	const input = paymentInput("CNY", "700");
	const race = await Promise.allSettled([
		payments.save(buyer, input),
		payments.save(buyer, input),
	]);
	expect(race.filter((x) => x.status === "fulfilled")).toHaveLength(1);
	const saved = race.find((x) => x.status === "fulfilled");
	if (saved?.status !== "fulfilled") throw Error("missing reservation");
	await expect(payments.save(buyer, paymentInput("USD", "1"))).rejects.toThrow(
		"超过采购金额",
	);
	const approved = await db.paymentRequest.update({
		where: { id: saved.value.id },
		data: { status: "APPROVED" },
	});
	expect(approved.purchaseAmount?.toString()).toBe("100");
	const partial = await payments.pay(accountant, {
		id: approved.id,
		version: approved.version,
		amount: "350",
		paymentDate: date,
	});
	expect(await report()).toMatchObject({
		requestedAmount: "100",
		paidAmount: "50",
		paidBaseAmount: "350",
		outstandingAmount: "50",
		outstandingCny: "350",
	});
	const final = await payments.pay(accountant, {
		id: approved.id,
		version: partial.version,
		amount: "350",
		paymentDate: date,
	});
	expect(await report()).toBeUndefined();
	await payments.voidPayment(accountant, {
		paymentId: final.paymentId,
		reason: "test",
	});
	expect(await report()).toMatchObject({
		paidAmount: "50",
		outstandingAmount: "50",
		outstandingCny: "350",
	});
	await db.paymentRequest.update({
		where: { id: approved.id },
		data: { purchaseAmount: null },
	});
	expect(await report()).toMatchObject({
		requestedAmount: "100",
		paidAmount: "50",
	});
});

test("物流候选与合同核对遵守成员可见范围", async () => {
	for (const [label, active, deletedAt] of [
		["active", true, null],
		["inactive", false, null],
		["deleted", true, new Date()],
	] as const) {
		const key = label + suffix;
		await db.logisticsCompany.create({
			data: { code: key, normalizedCode: key, name: key, active, deletedAt },
		});
	}
	const query = {
		payeeQuery: suffix,
		contractNumbers: [ownContract, otherContract],
	};
	const lookups = await payments.options(buyer, query);
	expect(lookups.unknownContracts).toEqual([otherContract.toUpperCase()]);
	expect(lookups.payees.filter((row) => row.kind === "logistics")).toHaveLength(
		0,
	);
	const all = await payments.options(accountant, query);
	expect(
		all.payees
			.filter((row) => row.kind === "logistics")
			.map((row) => row.label),
	).toEqual([`active${suffix}`]);
	expect(all.unknownContracts).toEqual([]);
});

test("本人采购关联在候选、保存和详情均限制销售订单行", async () => {
	const ownRole = `own-${suffix}`;
	await db.accessRole.create({
		data: {
			id: ownRole,
			name: ownRole,
			grants: [
				{ resource: "sales_order", action: "read", scope: "own" },
				{ resource: "supplier", action: "read", scope: "all" },
				...["read", "create", "update"].map((action) => ({
					resource: "purchase_order",
					action,
					scope: "own",
				})),
			],
		},
	});
	await db.accessMember.update({
		where: { userId: buyer },
		data: { roleIds: [ownRole] },
	});
	const options = await purchases.options(buyer, { salesQuery: suffix });
	expect(options.salesItems.map((row) => row.id)).toEqual([ownLine]);
	const form = (salesOrderItemId: string) =>
		purchaseOrderSaveInput.parse({
			supplierId: supplier,
			orderDate: date,
			currency: "CNY",
			items: [
				{
					productName: "item",
					quantity: "1",
					unitPrice: "1",
					currency: "CNY",
					salesOrderItemId,
				},
			],
		});
	await expect(purchases.save(buyer, form(otherLine))).rejects.toThrow(
		"不在可见范围内",
	);
	const saved = await purchases.save(buyer, form(ownLine));
	const detail = await purchases.detail(buyer, saved.id);
	expect(detail.items[0]?.salesOrderItem?.id).toBe(ownLine);
	await db.purchaseOrderItem.updateMany({
		where: { purchaseOrderId: saved.id },
		data: { salesOrderItemId: otherLine },
	});
	const restricted = await purchases.detail(buyer, saved.id);
	expect(restricted.items[0]?.salesOrderItem).toBeNull();
	expect(restricted.items[0]?.salesOrderItemId).toBeNull();
	await expect(
		purchases.save(buyer, {
			...form(ownLine),
			id: saved.id,
			version: saved.version,
		}),
	).rejects.toThrow("包含当前不可见的销售订单行");
	await db.accessMember.update({
		where: { userId: buyer },
		data: { roleIds: [buyer] },
	});
});

test("财务总计独立于分页，收款与成本沿用预估口径，回收清单覆盖采购与收款关联", async () => {
	const one = await db.salesOrder.findUniqueOrThrow({
		where: { orderNumber: ownContract },
	});
	const two = await db.salesOrder.findUniqueOrThrow({
		where: { orderNumber: otherContract },
	});
	await db.salesOrder.updateMany({
		where: { id: { in: [one.id, two.id] } },
		data: { exchangeRate: 700 },
	});
	const fund = await db.fundAccount.create({
		data: {
			name: suffix,
			normalizedName: suffix,
			holder: "test",
			bank: "test",
			number: "1",
		},
	});
	const receipts = new ReceiptsService(db, access);
	const create = (
		amount: string,
		allocations: {
			salesOrderId: string;
			orderAmount: string;
			receiptAmount: string;
		}[],
	) =>
		receipts.create(
			accountant,
			receiptCreateInput.parse({
				companyId: one.companyId,
				fundAccountId: fund.id,
				receiptDate: date,
				currency: "USD",
				amount,
				allocations,
			}),
		);
	await create("20", [
		{ salesOrderId: one.id, orderAmount: "20", receiptAmount: "20" },
	]);
	await create("30", []);
	await create("40", []);
	const unallocated = await receipts.list(
		accountant,
		receiptListInput.parse({
			companyId: one.companyId,
			state: "unallocated",
			page: 2,
			pageSize: 1,
			sort: "amount",
			dir: "asc",
		}),
	);
	expect(unallocated.total).toBe(2);
	expect(unallocated.rows.map((row) => row.unallocatedAmount)).toEqual(["40"]);
	const query = { q: suffix, pageSize: 1 };
	const ar = await finance.receivables(
		accountant,
		receivablesInput.parse({
			...query,
			page: 2,
			sort: "outstandingCny",
			dir: "desc",
		}),
	);
	expect(ar.rows.map((row) => row.outstandingCny)).toEqual(["560"]);
	expect(ar.summary.outstandingCny).toBe("1260");
	const purchasesForOrder = await purchases.save(
		buyer,
		purchaseOrderSaveInput.parse({
			supplierId: supplier,
			currency: "CNY",
			orderDate: date,
			shippingCost: "10",
			items: [
				{
					productName: "item",
					quantity: "1",
					unitPrice: "20",
					currency: "CNY",
					salesOrderItemId: ownLine,
				},
			],
		}),
	);
	await db.purchaseOrder.update({
		where: { id: purchasesForOrder.id },
		data: {
			status: "APPROVED",
			submittedById: buyer,
			submittedAt: new Date(),
			approverId: accountant,
			approvedById: accountant,
			approvedAt: new Date(),
		},
	});
	const profit = await finance.profit(
		accountant,
		profitInput.parse({ ...query, sort: "grossProfitCny", dir: "asc" }),
	);
	expect(profit.rows[0]).toMatchObject({
		id: one.id,
		purchaseCostCny: "20",
		grossProfitCny: "680",
		receivedCny: "140",
	});
	expect(profit.summary).toMatchObject({
		revenueCny: "1400",
		grossProfitCny: "1380",
		withoutPurchase: 1,
	});
	const impact = await db.$transaction((tx) =>
		customerDeletionLinkedInventory(tx, one.companyId),
	);
	expect(impact.counts).toMatchObject({
		purchaseItems: "1",
		receipts: "3",
		receiptAllocations: "1",
	});
});

test("公司范围缺失时财务应收明确拒绝，应付仍然可读", async () => {
	const id = `limited-${suffix}`;
	await db.user.create({ data: { id, name: id, email: `${id}@example.test` } });
	await db.member.create({
		data: {
			id,
			userId: id,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessMember.create({
		data: { userId: id, roleIds: ["fumeng_payment_registrar"] },
	});
	await expect(
		finance.receivables(id, receivablesInput.parse({})),
	).rejects.toThrow("客户读取范围");
	expect(
		(await finance.payables(id, payablesInput.parse({ supplierId: supplier })))
			.total,
	).toBeGreaterThan(0);
});

test("历史采购按负责人读取，快搜的结果可由同一成员打开", async () => {
	const archive = (label: string, ownerId: string | null) =>
		db.purchaseOrder.create({
			data: {
				poNumber: label + suffix,
				currency: "USD",
				legacySource: "FUMENG",
				legacySourceId: label + suffix,
				legacyNumber: label + suffix,
				status: "HISTORICAL",
				ownerId,
			},
		});
	const own = await archive("own", buyer);
	const other = await archive("other", accountant);
	const unassigned = await archive("unassigned", null);
	const archived = await purchases.list(
		buyer,
		purchaseOrderListInput.parse({ source: "fumeng", q: suffix }),
	);
	expect(archived.rows.map((row) => row.id)).toEqual([own.id]);
	await expect(purchases.detail(buyer, other.id)).rejects.toThrow();
	await expect(purchases.detail(buyer, unassigned.id)).rejects.toThrow();
	const guarded = accessDatabase(db);
	const quick = new SearchService(guarded);
	const results = await withAccess(
		await access.requestContext(buyer, "search.quick", false),
		() => quick.quick(suffix, buyer),
	);
	expect(
		results.hits
			.filter((row) => row.kind === "purchaseOrder")
			.map((row) => row.id),
	).toEqual([own.id]);
	expect(
		results.hits
			.filter((row) => row.kind === "salesOrder")
			.map((row) => row.label),
	).toEqual([ownContract]);
	expect(
		results.hits.some((row) => row.kind === "supplier" && row.id === supplier),
	).toBe(true);
	expect(results.hits.some((row) => row.kind === "receipt")).toBe(false);
	const shipment = await new ShipmentsService(db).save(
		accountant,
		shipmentSaveInput.parse({
			shipmentDate: date,
			shipmentType: "SEA",
			trackingNo: suffix,
			items: [{ salesOrderItemId: ownLine, quantity: "1" }],
		}),
	);
	const request = await payments.save(
		buyer,
		paymentRequestSaveInput.parse({
			kind: "OTHER",
			payee: `trade-${suffix}`,
			currency: "CNY",
			amount: "1",
			applyDate: date,
		}),
	);
	const company = await db.company.findFirstOrThrow({
		where: { name: ownContract },
	});
	const receipt = await db.receipt.findFirstOrThrow({
		where: { companyId: company.id },
	});
	for (const [kind, id, term] of [
		["shipment", shipment.id, suffix],
		["paymentRequest", request.id, request.requestNumber],
		["receipt", receipt.id, receipt.receiptNumber],
	] as const) {
		const found = await withAccess(
			await access.requestContext(accountant, "search.quick", false),
			() => quick.quick(term, accountant),
		);
		expect(found.hits.some((row) => row.kind === kind && row.id === id)).toBe(
			true,
		);
	}
});

test("唯一审批人离职前阻断，在途单移交后可停用并保留历史", async () => {
	const id = `approver-${suffix}`;
	await db.user.create({ data: { id, name: id, email: `${id}@example.test` } });
	await db.member.create({
		data: {
			id,
			userId: id,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	const request = await db.paymentRequest.create({
		data: {
			requestNumber: id,
			amount: 1,
			currency: "CNY",
			ownerId: buyer,
			submittedById: buyer,
			approverId: id,
			status: "PENDING_APPROVAL",
		},
	});
	const accounts = new AccessAccountsService(db);
	await expect(accounts.remove(accountant, id)).rejects.toThrow(
		"没有可用审批人",
	);
	expect(
		(await db.user.findUniqueOrThrow({ where: { id } })).disabledAt,
	).toBeNull();
	await db.paymentRequest.update({
		where: { id: request.id },
		data: { status: "APPROVED", approvedById: id },
	});
	await db.approverRestriction.create({
		data: { approverId: id, submitterIds: [buyer] },
	});
	await accounts.remove(accountant, id);
	expect(
		await db.approverRestriction.findUnique({ where: { approverId: id } }),
	).toBeNull();
	expect(
		(await db.paymentRequest.findUniqueOrThrow({ where: { id: request.id } }))
			.approvedById,
	).toBe(id);
});
