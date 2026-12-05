import { expect, test } from "bun:test";
import { db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { DashboardService } from "../src/dashboard/dashboard.service";
import { ORDER_EXCHANGE_RATE_RULE_ID } from "../src/deals/order-exchange-rate";
import {
	QuotationFxAlertService,
	quotationFxTaskId,
} from "../src/quotations/quotation-fx-alert.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

test("shows one actionable appreciation alert per eligible quotation and owner", async () => {
	const owner = "fx-alert-owner";
	const companyId = "fx-alert-company";
	const day = new Date("2026-12-02");
	const now = new Date("2026-12-02T04:00:00.000Z");
	const quotationDate = new Date("2026-12-01");
	const service = new QuotationFxAlertService(db);
	const dashboard = new DashboardService(db);
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			slug: "fx-alert",
			name: "FX Alert",
			createdAt: now,
		},
	});
	await db.user.create({
		data: { id: owner, name: owner, email: "fx-alert@example.test" },
	});
	await db.member.create({
		data: {
			id: owner,
			organizationId: WORKSPACE_ID,
			role: "owner",
			userId: owner,
			createdAt: now,
		},
	});
	await db.company.create({
		data: { id: companyId, name: "FX Alert Customer", ownerId: owner },
	});
	await db.orderExchangeRateRule.upsert({
		where: { id: ORDER_EXCHANGE_RATE_RULE_ID },
		create: {
			id: ORDER_EXCHANGE_RATE_RULE_ID,
			appreciationThresholdPercent: 2,
		},
		update: { appreciationThresholdPercent: 2 },
	});
	await db.orderExchangeRate.createMany({
		data: [
			{ currency: "CAD", effectiveDate: quotationDate, rate: "500" },
			{ currency: "CAD", effectiveDate: day, rate: "489.9020" },
			{ currency: "AUD", effectiveDate: quotationDate, rate: "450" },
			{ currency: "AUD", effectiveDate: day, rate: "460" },
		],
	});
	const quote = (
		id: string,
		data: Partial<Prisma.QuotationUncheckedCreateInput> = {},
	) =>
		db.quotation.create({
			data: {
				id,
				companyId,
				quotationDate,
				quoteNumber: id,
				version: 1,
				currency: "CAD",
				exchangeRate: "500",
				status: "SENT",
				...data,
			},
		});
	await quote("fx-needs-revision");
	await quote("fx-date-baseline", { exchangeRate: null });
	await quote("fx-currency-rises", { currency: "AUD", exchangeRate: "450" });
	await quote("fx-threshold-not-met", { exchangeRate: "495" });
	await quote("fx-threshold-equal", { exchangeRate: "499.9000" });
	await quote("fx-stale", { quotationDate: new Date("2026-10-01") });
	await quote("fx-invalid", { validUntil: new Date("2026-11-30") });
	await quote("fx-declined", { status: "DECLINED" });
	await quote("fx-superseded");
	await quote("fx-revised", {
		rootQuotationId: "fx-superseded",
		parentQuotationId: "fx-superseded",
		version: 2,
		exchangeRate: "490",
	});
	await quote("fx-converted");
	await db.salesOrder.create({
		data: {
			orderNumber: "fx-converted",
			companyId,
			quotationId: "fx-converted",
			totalAmount: 100,
		},
	});
	expect(await service.scan(now)).toEqual({ created: 2 });
	expect(await service.scan(now)).toEqual({ created: 0 });
	const first = await dashboard.summary(owner, { scope: "me" }, now);
	expect(first.todayTasks.map((task) => task.quotationId).sort()).toEqual([
		"fx-date-baseline",
		"fx-needs-revision",
	]);
	expect(
		first.todayTasks.every((task) => task.subject?.includes("2.02%")),
	).toBe(true);
	await db.salesOrder.create({
		data: {
			orderNumber: "fx-new-order",
			companyId,
			quotationId: "fx-needs-revision",
			totalAmount: 100,
		},
	});
	const nextDay = new Date("2026-12-03T04:00:00.000Z");
	expect(await service.scan(nextDay)).toEqual({ created: 0 });
	const next = await dashboard.summary(owner, { scope: "me" }, nextDay);
	expect(next.overdueTasks.map((task) => task.quotationId)).toEqual([
		"fx-date-baseline",
	]);
	const effectiveDate = new Date("2026-12-03");
	const where = { currency_effectiveDate: { currency: "CAD", effectiveDate } };
	await db.orderExchangeRate.create({
		data: { currency: "CAD", effectiveDate, rate: "500" },
	});
	expect(await service.scan(nextDay)).toEqual({ created: 0 });
	expect(
		(await dashboard.summary(owner, { scope: "me" }, nextDay)).overdueTasks,
	).toEqual([]);
	await db.orderExchangeRate.update({ where, data: { rate: "489.9020" } });
	expect(await service.scan(nextDay)).toEqual({ created: 1 });
	const reopened = (await dashboard.summary(owner, { scope: "me" }, nextDay))
		.todayTasks;
	expect(reopened.map((task) => task.quotationId)).toEqual([
		"fx-date-baseline",
	]);
	await db.activity.update({
		where: { id: quotationFxTaskId("fx-date-baseline", owner) },
		data: { completedAt: nextDay },
	});
	expect(await service.scan(nextDay)).toEqual({ created: 0 });
	expect(
		(await dashboard.summary(owner, { scope: "me" }, nextDay)).todayTasks,
	).toEqual([]);
});
