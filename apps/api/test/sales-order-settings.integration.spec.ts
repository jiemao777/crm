import { beforeAll, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { authenticatedAccessContext } from "../src/access/authenticated-access-context";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { orderCreateInput, orderListInput } from "../src/deals/deals.contracts";
import { DealsService } from "../src/deals/deals.service";
import { SalesOrderAttachmentsService } from "../src/deals/sales-order-attachments.service";
import { SalesOrderSettingsService } from "../src/deals/sales-order-settings.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const owner = "owned-orders-owner";
const admin = "owned-orders-admin";
const member = "owned-orders-member";
const dealId = "owned-orders-deal";
let buyerId: string;
const settings = new SalesOrderSettingsService(db);
const agent = new AgentTriggerService(db);
const inquiryChanged = spyOn(agent, "inquiryChanged").mockResolvedValue(
	undefined,
);
const deals = new DealsService(db, new ActivityStampService(db), agent);

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			slug: "order-settings-test",
			name: "Order settings",
			createdAt: new Date(),
		},
	});
	for (const [id, role] of [
		[owner, "owner"],
		[admin, "admin"],
		[member, "member"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role,
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId: id } });
	}
	const company = await db.company.create({
		data: { name: "Order settings customer", ownerId: member },
	});
	buyerId = company.id;
	await db.deal.create({
		data: {
			id: dealId,
			companyId: company.id,
			name: "Owned inquiry",
			ownerId: member,
		},
	});
});

function status(
	name: string,
	phase: "DRAFT" | "CONFIRMED" | "IN_PRODUCTION",
	sortOrder: number,
) {
	return settings.save(owner, { version: 0, name, phase, sortOrder });
}

test("only owners and admins manage versions and audit status changes", async () => {
	expect((await settings.get(member)).canManage).toBe(false);
	await expect(settings.get("outsider")).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(
		settings.save(member, {
			version: 0,
			sortOrder: 0,
			name: "Forbidden",
			phase: "DRAFT",
		}),
	).rejects.toBeInstanceOf(ForbiddenException);
	const row = await settings.save(admin, {
		version: 0,
		name: "For version test",
		phase: "DRAFT",
		sortOrder: 20,
	});
	expect(row.version).toBe(1);
	await expect(status(row.name, "DRAFT", 30)).rejects.toBeInstanceOf(
		ConflictException,
	);
	const order = await db.salesOrder.create({
		data: {
			companyId: buyerId,
			dealId,
			totalAmount: 1,
			orderNumber: "WP6-phase",
			approvalState: "APPROVED",
			statusOptionId: row.id,
		},
	});
	const sameVersion = await Promise.allSettled([
		settings.save(admin, {
			...row,
			name: "Version one winner A",
			phase: "CONFIRMED",
			sortOrder: 4,
		}),
		settings.save(owner, {
			...row,
			name: "Version one winner B",
			phase: "CONFIRMED",
			sortOrder: 4,
		}),
	]);
	expect(
		sameVersion.filter((result) => result.status === "fulfilled"),
	).toHaveLength(1);
	const rejected = sameVersion.find((result) => result.status === "rejected");
	expect(rejected?.reason).toBeInstanceOf(ConflictException);
	const saved = (await settings.get(owner)).statuses.find(
		({ id }) => id === row.id,
	);
	expect(saved).toMatchObject({ version: 2, phase: "CONFIRMED", sortOrder: 4 });
	expect(
		(await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } })).status,
	).toBe("CONFIRMED");
	await expect(
		settings.remove(owner, { id: row.id, version: 1 }),
	).rejects.toBeInstanceOf(ConflictException);
	const history = await db.accessAudit.findMany({
		where: { targetId: row.id },
		orderBy: { createdAt: "asc" },
	});
	expect(history.map((entry) => entry.action)).toEqual([
		"salesOrderStatus.create",
		"salesOrderStatus.update",
	]);
	expect(history[0]?.actorId).toBe(admin);
	expect(history[1]?.before).toMatchObject({ version: 1 });
	expect(history[1]?.after).toMatchObject({ version: 2, phase: "CONFIRMED" });
});

test("configured transitions protect explicit and legacy updates without affecting other edits", async () => {
	const from = await status("开始", "CONFIRMED", 2);
	const to = await status("生产验收", "IN_PRODUCTION", 0);
	const order = await db.salesOrder.create({
		data: {
			companyId: buyerId,
			dealId,
			totalAmount: 7,
			orderNumber: "WP6-transition",
			status: "CONFIRMED",
			approvalState: null,
			statusOptionId: from.id,
		},
	});
	const pair = { fromId: from.id, toId: to.id };
	await deals.updateOrder(order.id, { statusOptionId: to.id }, member);
	await deals.updateOrder(order.id, { statusOptionId: from.id }, member);
	await expect(
		settings.setTransition(member, {
			...pair,
			allowed: false,
			expectedAllowed: true,
		}),
	).rejects.toBeInstanceOf(ForbiddenException);
	const changes = await Promise.allSettled(
		[owner, admin].map((actor) =>
			settings.setTransition(actor, {
				...pair,
				allowed: false,
				expectedAllowed: true,
			}),
		),
	);
	expect(
		changes.filter((result) => result.status === "fulfilled"),
	).toHaveLength(1);
	expect(
		changes.find((result) => result.status === "rejected")?.reason,
	).toBeInstanceOf(ConflictException);
	await expect(
		settings.setTransition(owner, {
			...pair,
			allowed: true,
			expectedAllowed: true,
		}),
	).rejects.toBeInstanceOf(ConflictException);
	await expect(
		deals.updateOrder(
			order.id,
			{ status: "IN_PRODUCTION", notes: "must roll back" },
			member,
		),
	).rejects.toThrow("订单状态不能从「开始」流转到「生产验收」");
	await expect(
		deals.updateOrder(order.id, { statusOptionId: to.id }, member),
	).rejects.toBeInstanceOf(BadRequestException);
	expect(
		await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } }),
	).toMatchObject({
		statusOptionId: from.id,
		status: "CONFIRMED",
		notes: null,
	});
	await deals.updateOrder(
		order.id,
		{ statusOptionId: from.id, notes: "same status" },
		member,
	);
	await deals.updateOrder(order.id, { notes: "other fields" }, member);
	await settings.setTransition(admin, {
		...pair,
		allowed: true,
		expectedAllowed: false,
	});
	await deals.updateOrder(order.id, { status: "IN_PRODUCTION" }, member);
	expect(
		await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } }),
	).toMatchObject({
		statusOptionId: to.id,
		status: "IN_PRODUCTION",
		notes: "other fields",
	});
	expect((await settings.get(owner)).blocked).not.toContainEqual(pair);
	expect(
		await db.accessAudit.count({
			where: { targetId: from.id, action: "salesOrderStatus.transition" },
		}),
	).toBe(2);
});

test("deleting a used status clears both rule directions and preserves its order and phase", async () => {
	const removed = await status("要删除的状态", "CONFIRMED", 33);
	const other = await status("保留的状态", "DRAFT", 90);
	const order = await db.salesOrder.create({
		data: {
			companyId: buyerId,
			dealId,
			totalAmount: 10,
			orderNumber: "WP6-deleted-status",
			status: "CONFIRMED",
			statusOptionId: removed.id,
		},
	});
	await settings.setTransition(owner, {
		fromId: removed.id,
		toId: other.id,
		allowed: false,
		expectedAllowed: true,
	});
	await settings.setTransition(owner, {
		fromId: other.id,
		toId: removed.id,
		allowed: false,
		expectedAllowed: true,
	});
	await settings.remove(owner, { id: removed.id, version: removed.version });
	expect(
		await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } }),
	).toMatchObject({ statusOptionId: null, status: "CONFIRMED" });
	expect(
		await db.salesOrderBlockedTransition.count({
			where: { OR: [{ fromId: removed.id }, { toId: removed.id }] },
		}),
	).toBe(0);
	const filteredBy = (value: string) =>
		deals.orderList(
			orderListInput.parse({ status: value, orderNumber: order.orderNumber }),
		);
	expect((await filteredBy("all")).rows.map(({ id }) => id)).toEqual([
		order.id,
	]);
	expect((await filteredBy("CONFIRMED")).rows).toEqual([]);
	expect((await filteredBy(removed.id)).rows).toEqual([]);
	await deals.updateOrder(order.id, { statusOptionId: other.id }, member);
	expect(
		await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } }),
	).toMatchObject({ statusOptionId: other.id, status: "DRAFT" });
});

test("payment plan templates continue to snapshot the selected version when an order is created", async () => {
	const name = "WP6 template";
	const installments = [
		{ name: "定金", basisPoints: 3000 },
		{ name: "尾款", basisPoints: 7000 },
	];
	await expect(
		deals.savePaymentPlan({ name, installments, version: 0 }, member),
	).rejects.toBeInstanceOf(ForbiddenException);
	const plan = await deals.savePaymentPlan(
		{ name, installments, version: 0 },
		owner,
	);
	const create = orderCreateInput.parse({
		dealId,
		currency: "CNY",
		items: [{ description: "sample", quantity: 1, unitPrice: 100 }],
		paymentPlanId: plan.id,
		expectedPaymentPlanVersion: plan.version,
	});
	const order = await deals.createOrder(create, member);
	await deals.savePaymentPlan(
		{ id: plan.id, name: "WP6 renamed", installments, version: plan.version },
		owner,
	);
	const snapshot = await db.orderPaymentPlan.findUniqueOrThrow({
		where: { orderId: order.id },
	});
	expect(snapshot).toMatchObject({ name, templateVersion: 1, installments });
	await expect(deals.createOrder(create, member)).rejects.toThrow(
		"付款计划已变化",
	);
});

test("quotation conversion starts with a configured draft status and respects its outgoing rules", async () => {
	const draft = await status("报价转订单草稿", "DRAFT", 0);
	const shipped = await status("后续确认", "CONFIRMED", 91);
	const quote = await db.quotation.create({
		data: {
			companyId: buyerId,
			dealId,
			version: 1,
			quoteNumber: "WP6-quote",
			total: 1,
		},
	});
	const order = await deals.convertQuotationToOrder(quote.id, member);
	expect(
		await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } }),
	).toMatchObject({ status: "DRAFT", statusOptionId: draft.id });
	await settings.setTransition(owner, {
		fromId: draft.id,
		toId: shipped.id,
		allowed: false,
		expectedAllowed: true,
	});
	await expect(
		deals.updateOrder(order.id, { statusOptionId: shipped.id }, member),
	).rejects.toBeInstanceOf(BadRequestException);
	expect(await deals.convertQuotationToOrder(quote.id, member)).toMatchObject({
		id: order.id,
		created: false,
	});
	expect(inquiryChanged).toHaveBeenCalledTimes(1);
});

test("delegated order settings and attachments leave customer and order mutation scopes intact", async () => {
	const specialist = "owned-orders-specialist";
	await db.user.create({
		data: {
			id: specialist,
			name: specialist,
			email: `${specialist}@example.test`,
		},
	});
	await db.member.create({
		data: {
			id: specialist,
			userId: specialist,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessRole.create({
		data: {
			id: specialist,
			name: "Order follow-up",
			grants: [
				{ resource: "sales_order", action: "read", scope: "all" },
				{ resource: "sales_order", action: "upload_attachment", scope: "all" },
				{ resource: "sales_order", action: "delete_attachment", scope: "all" },
			],
		},
	});
	await db.accessMember.create({
		data: { userId: specialist, roleIds: [specialist] },
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	const access = new AccessService(db);
	const scoped = accessDatabase(db);
	const scopedDeals = new DealsService(
		scoped,
		new ActivityStampService(scoped),
		agent,
	);
	const scopedSettings = new SalesOrderSettingsService(scoped);
	const attachments = new SalesOrderAttachmentsService(scoped);
	const context = (path: string, mutation = false) =>
		authenticatedAccessContext(db, access, specialist, path, mutation);
	const option = await status("Order delegation fixture", "DRAFT", 60);
	const { companyId } = await db.deal.findUniqueOrThrow({
		where: { id: dealId },
	});
	const order = await db.salesOrder.create({
		data: {
			companyId,
			dealId,
			totalAmount: 19,
			orderNumber: "WP-delegation-order",
			approvalState: "APPROVED",
			statusOptionId: option.id,
		},
	});
	const other = await db.salesOrder.create({
		data: {
			companyId,
			dealId,
			totalAmount: 21,
			orderNumber: "WP-delegation-other",
			approvalState: "APPROVED",
		},
	});
	const list = await withAccess(await context("deals.orderList"), () =>
		scopedDeals.orderList(orderListInput.parse({})),
	);
	expect(list.rows.some((row) => row.id === order.id)).toBe(true);
	expect(
		await withAccess(await context("deals.order"), () =>
			scopedDeals.order(order.id, specialist),
		),
	).toMatchObject({ id: order.id, canEdit: false });
	expect(
		await withAccess(await context("deals.byId"), () =>
			scoped.deal.findUnique({ where: { id: dealId } }),
		),
	).toBeNull();
	await expect(context("companies.byId")).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(context("deals.updateOrder", true)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(
		scopedDeals.exportOwnOrders(orderListInput.parse({}), specialist),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect((await scopedSettings.get(specialist)).canManage).toBe(false);
	await expect(
		context("salesOrderSettings.saveStatus", true),
	).rejects.toBeInstanceOf(ForbiddenException);

	const file = {
		name: "order-proof.txt",
		contentType: "text/plain",
		storageKey: randomUUID(),
		byteSize: 1,
		sha256: "a".repeat(64),
	};
	await expect(
		attachments.uploadTarget(member, order.id),
	).rejects.toBeInstanceOf(ForbiddenException);
	const target = await attachments.uploadTarget(specialist, order.id);
	const added = await attachments.commit(specialist, order.id, target, file);
	expect(
		await attachments.receipt(specialist, order.id, companyId, file),
	).toEqual(added);
	expect((await attachments.list(specialist, order.id)).rows).toMatchObject([
		added,
	]);
	expect((await attachments.list(specialist, other.id)).rows).toEqual([]);
	await expect(
		attachments.remove(specialist, other.id, added.id, added.version),
	).rejects.toThrow("订单附件不存在");
	await expect(
		attachments.remove(specialist, order.id, added.id, added.version + 1),
	).rejects.toBeInstanceOf(ConflictException);
	await attachments.remove(specialist, order.id, added.id, added.version);
	expect((await attachments.list(specialist, order.id)).rows).toEqual([]);

	await db.accessRole.create({
		data: {
			id: "delegated-order-settings",
			name: "Order settings delegate",
			grants: [{ resource: "settings", action: "manage_orders", scope: "all" }],
		},
	});
	await db.accessMember.update({
		where: { userId: specialist },
		data: { roleIds: [specialist, "delegated-order-settings"] },
	});
	expect((await scopedSettings.get(specialist)).canManage).toBe(true);
	await withAccess(await context("salesOrderSettings.saveStatus", true), () =>
		scopedSettings.save(specialist, { ...option, phase: "CONFIRMED" }),
	);
	expect(
		await db.salesOrder.findUnique({ where: { id: order.id } }),
	).toMatchObject({ status: "CONFIRMED" });
	const plan = await withAccess(
		await context("deals.savePaymentPlan", true),
		() =>
			scopedDeals.savePaymentPlan(
				{
					name: "Delegated plan",
					version: 0,
					installments: [{ name: "Single", basisPoints: 10000 }],
				},
				specialist,
			),
	);
	expect(plan.version).toBe(1);
	await expect(context("fundAccounts.save", true)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	const ownCompany = await db.company.create({
		data: { name: "Own export customer", ownerId: specialist },
	});
	const ownDeal = await db.deal.create({
		data: {
			name: "Own export deal",
			companyId: ownCompany.id,
			ownerId: specialist,
		},
	});
	await db.salesOrder.create({
		data: {
			companyId: ownDeal.companyId,
			dealId: ownDeal.id,
			totalAmount: 17,
			orderNumber: "WP-own-export",
			orderName: "=1+1",
		},
	});
	await db.accessRole.create({
		data: {
			id: "export-own-order",
			name: "Own order export",
			grants: [
				{ resource: "sales_order", action: "export", scope: "own" },
				{ resource: "company", action: "read", scope: "own" },
			],
		},
	});
	await db.accessMember.update({
		where: { userId: specialist },
		data: { roleIds: { push: "export-own-order" } },
	});
	const csv = await withAccess(await context("deals.exportOwnOrders"), () =>
		scopedDeals.exportOwnOrders(orderListInput.parse({}), specialist),
	);
	expect(csv).toContain("WP-own-export");
	expect(csv).toContain("'=1+1");
	expect(csv).not.toContain(order.orderNumber);
	await db.customerRecycleEntry.create({
		data: { companyId, deletedById: owner },
	});
	expect(
		await withAccess(await context("deals.order"), () =>
			scopedDeals.order(order.id, specialist),
		),
	).toBeNull();
	await expect(attachments.list(specialist, order.id)).rejects.toThrow(
		"销售订单不存在",
	);
});
