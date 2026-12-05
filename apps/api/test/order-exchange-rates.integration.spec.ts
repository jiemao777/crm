import { beforeAll, expect, spyOn, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	orderCreateInput,
	quotationCreateInput,
} from "../src/deals/deals.contracts";
import { DealsService } from "../src/deals/deals.service";
import { saveExchangeRateInput } from "../src/deals/exchange-rates.contracts";
import { ExchangeRatesService } from "../src/deals/exchange-rates.service";
import { shanghaiDay } from "../src/quotations/quotation-rate";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const owner = "owned-fx-owner";
const admin = "owned-fx-admin";
const member = "owned-fx-member";
const dealId = "owned-fx-deal";
const rates = new ExchangeRatesService(db);
const agent = new AgentTriggerService(db);
spyOn(agent, "inquiryChanged").mockResolvedValue(undefined);
const orders = new DealsService(db, new ActivityStampService(db), agent);

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Exchange test",
			slug: "exchange-test",
			createdAt: new Date(),
		},
	});
	for (const [userId, role] of [
		[owner, "owner"],
		[admin, "admin"],
		[member, "member"],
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
	const company = await db.company.create({
		data: { name: "Owned exchange buyer", ownerId: member },
	});
	await db.deal.create({
		data: {
			id: dealId,
			companyId: company.id,
			name: "Owned exchange inquiry",
			ownerId: member,
		},
	});
});

const row = (
	currency: string,
	effectiveDate: string,
	rate: string,
	version = 0,
) => saveExchangeRateInput.parse({ currency, effectiveDate, rate, version });

async function createOrder(
	currency: string,
	orderDate?: string | null,
	exchangeRate?: number | null,
) {
	const result = await orders.createOrder(
		orderCreateInput.parse({
			dealId,
			currency,
			orderDate,
			exchangeRate,
			items: [{ description: "Part", quantity: 1, unitPrice: 100 }],
		}),
		member,
	);
	return db.salesOrder.findUniqueOrThrow({ where: { id: result.id } });
}

test("validates dates, currency, and storage precision", () => {
	expect(row(" usd ", "2026-11-17", "700.0001").currency).toBe("USD");
	for (const input of [
		{ currency: "CNY" },
		{ currency: "US" },
		{ effectiveDate: "2026-02-30" },
		{ rate: "0.0000" },
		{ rate: "700.00001" },
		{ rate: "999999999.0001" },
	])
		expect(
			saveExchangeRateInput.safeParse({
				currency: "USD",
				effectiveDate: "2026-11-17",
				rate: "700",
				version: 0,
				...input,
			}).success,
		).toBe(false);
});

test("last effective rate wins and management is versioned, permissioned, and audited", async () => {
	expect(await rates.list(member, 1)).toMatchObject({
		canManage: false,
		rule: { enabled: true, version: 0 },
	});
	await expect(rates.list("outsider", 1)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(
		rates.save(member, row("USD", "2026-01-01", "690")),
	).rejects.toBeInstanceOf(ForbiddenException);
	const early = await rates.save(owner, row("usd", "2026-11-01", "700.0123"));
	await rates.save(admin, row("USD", "2026-11-15", "710"));
	await rates.save(owner, row("USD", "2026-12-01", "725"));
	expect(early).toMatchObject({
		currency: "USD",
		version: 1,
		rate: "700.0123",
	});
	expect(
		await rates.preview(member, { currency: "USD", orderDate: "2026-10-31" }),
	).toMatchObject({ rate: null, source: "missing" });
	expect(
		await rates.preview(member, { currency: "USD", orderDate: "2026-11-01" }),
	).toMatchObject({ rate: 700.0123, effectiveDate: "2026-11-01" });
	expect(
		await rates.preview(member, { currency: "USD", orderDate: "2026-11-30" }),
	).toMatchObject({ rate: 710, effectiveDate: "2026-11-15" });
	await expect(
		rates.save(owner, row("USD", "2026-11-01", "735")),
	).rejects.toBeInstanceOf(ConflictException);
	const edits = await Promise.allSettled([
		rates.save(owner, row("USD", "2026-11-01", "705.4321", 1)),
		rates.save(admin, row("USD", "2026-11-01", "705.4321", 1)),
	]);
	expect(edits.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
	expect(
		edits.find((edit) => edit.status === "rejected")?.reason,
	).toBeInstanceOf(ConflictException);
	const list = await rates.list(owner, 1);
	expect(
		list.rows.find(
			({ currency, effectiveDate }) =>
				currency === "USD" && effectiveDate === "2026-11-01",
		),
	).toMatchObject({ rate: "705.4321", version: 2 });
	const history = await rates.history(owner, 1);
	expect(
		history.rows.filter(({ operation }) => operation === "create"),
	).toHaveLength(3);
	expect(
		history.rows.find(({ operation }) => operation === "update"),
	).toMatchObject({
		before: { rate: "700.0123", version: 1 },
		after: { rate: "705.4321", version: 2 },
	});
	expect(
		history.rows.every(({ actor }) => actor === owner || actor === admin),
	).toBe(true);
});

test("order creation snapshots the dated rate, supports overrides, and protects history", async () => {
	await rates.save(owner, row("EUR", "2025-01-01", "750.0312"));
	await rates.save(owner, row("EUR", "2025-03-01", "770"));
	const automatic = await createOrder("eur", "2025-02-10");
	const manual = await createOrder("EUR", "2025-02-10", 766.5);
	const omitted = await createOrder("EUR", null);
	const cleared = await createOrder("EUR", "2025-02-10", null);
	const base = await createOrder("CNY", "2025-02-10", 124);
	expect(automatic.exchangeRate?.toNumber()).toBe(750.0312);
	expect(manual.exchangeRate?.toNumber()).toBe(766.5);
	expect(omitted.exchangeRate).toBeNull();
	expect(cleared.exchangeRate).toBeNull();
	expect(base.exchangeRate?.toNumber()).toBe(100);
	await rates.save(admin, row("EUR", "2025-01-01", "761", 1));
	await orders.updateOrder(
		automatic.id,
		{ orderDate: "2025-04-02", notes: "updated date" },
		member,
	);
	expect(
		(
			await db.salesOrder.findUniqueOrThrow({ where: { id: automatic.id } })
		).exchangeRate?.toNumber(),
	).toBe(750.0312);
	expect(
		(await createOrder("EUR", "2025-02-11")).exchangeRate?.toNumber(),
	).toBe(761);
	const legacy = await db.salesOrder.create({
		data: {
			companyId: (await db.deal.findUniqueOrThrow({ where: { id: dealId } }))
				.companyId,
			dealId,
			orderNumber: "legacy-cny",
			currency: "CNY",
			exchangeRate: 99,
			totalAmount: 100,
		},
	});
	await orders.updateOrder(
		legacy.id,
		{ currency: "CNY", notes: "keep historical rate" },
		member,
	);
	expect(
		(
			await db.salesOrder.findUniqueOrThrow({ where: { id: legacy.id } })
		).exchangeRate?.toNumber(),
	).toBe(99);
});

test("turning off the order rule is versioned and leaves manual and CNY rates available", async () => {
	await rates.save(owner, row("JPY", "2025-01-01", "4.1234"));
	const existing = await createOrder("JPY", "2025-11-17");
	await expect(
		rates.setRule(member, { enabled: false, version: 0 }),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect(await rates.setRule(admin, { enabled: false, version: 0 })).toEqual({
		enabled: false,
		version: 1,
	});
	await expect(
		rates.setRule(owner, { enabled: true, version: 0 }),
	).rejects.toBeInstanceOf(ConflictException);
	expect(
		await rates.preview(member, { currency: "JPY", orderDate: "2025-11-17" }),
	).toMatchObject({ rate: null, source: "disabled" });
	expect(await rates.preview(member, { currency: "CNY" })).toMatchObject({
		rate: 100,
		source: "fixed",
	});
	expect((await createOrder("JPY", "2025-11-17")).exchangeRate).toBeNull();
	expect(
		(await createOrder("JPY", "2025-11-17", 4.3)).exchangeRate?.toNumber(),
	).toBe(4.3);
	expect(
		(
			await db.salesOrder.findUniqueOrThrow({ where: { id: existing.id } })
		).exchangeRate?.toNumber(),
	).toBe(4.1234);
	expect(
		(await rates.history(owner, 1)).rows.find(
			({ operation }) => operation === "rule",
		),
	).toMatchObject({
		actor: admin,
		before: { enabled: true, version: 0 },
		after: { enabled: false, version: 1 },
	});
	await rates.setRule(owner, { enabled: true, version: 1 });
});

test("quotation conversion snapshots only its new order and repeated conversion reuses that snapshot", async () => {
	await rates.save(owner, row("CAD", "2020-01-01", "490"));
	await rates.save(owner, row("CAD", "2099-01-01", "910"));
	const quote = await db.quotation.create({
		data: {
			companyId: (await db.deal.findUniqueOrThrow({ where: { id: dealId } }))
				.companyId,
			dealId,
			quoteNumber: "Owned exchange quote",
			version: 1,
			currency: "CAD",
			total: 100,
		},
	});
	const result = await orders.convertQuotationToOrder(quote.id, member);
	const created = await db.salesOrder.findUniqueOrThrow({
		where: { id: result.id },
	});
	expect(created.orderDate).toBeInstanceOf(Date);
	expect(created.exchangeRate?.toNumber()).toBe(490);
	await rates.save(owner, row("CAD", "2020-01-01", "510", 1));
	expect(await orders.convertQuotationToOrder(quote.id, member)).toMatchObject({
		id: result.id,
		created: false,
	});
	expect(
		(
			await db.salesOrder.findUniqueOrThrow({ where: { id: result.id } })
		).exchangeRate?.toNumber(),
	).toBe(490);
});

test("quotation snapshots survive rate changes and switch to the new currency when edited", async () => {
	const today = shanghaiDay(new Date());
	await rates.save(owner, row("GBP", today, "910.25"));
	await rates.save(owner, row("CAD", today, "512"));
	const quote = await orders.createQuotation(
		quotationCreateInput.parse({
			dealId,
			currency: "GBP",
			items: [{ productName: "Part", quantity: 1, unitPriceCents: 100 }],
		}),
		member,
	);
	const read = () =>
		db.quotation.findUniqueOrThrow({ where: { id: quote.id } });
	expect((await read()).exchangeRate?.toString()).toBe("910.25");
	await rates.save(owner, row("GBP", today, "890", 1));
	await orders.updateQuotation(quote.id, { notes: "Follow up" }, member);
	expect((await read()).exchangeRate?.toString()).toBe("910.25");
	await orders.updateQuotation(quote.id, { currency: "CAD" }, member);
	expect((await read()).exchangeRate?.toString()).toBe("512");
});

test("automation settings share the order rule version, validate the threshold, and audit changes", async () => {
	const before = (await rates.list(owner, 1)).rule;
	const input = {
		autoSyncEnabled: false,
		appreciationThresholdPercent: "2.25",
		version: before.version,
	};
	await expect(rates.setAutomation(member, input)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	expect(await rates.setAutomation(admin, input)).toMatchObject({
		autoSyncEnabled: false,
		appreciationThresholdPercent: "2.25",
		version: before.version + 1,
	});
	await expect(
		rates.setRule(admin, { enabled: false, version: before.version }),
	).rejects.toBeInstanceOf(ConflictException);
	expect((await rates.list(owner, 1)).rule.enabled).toBe(before.enabled);
	expect(
		(await rates.history(owner, 1)).rows.find(
			({ operation }) => operation === "automation",
		),
	).toMatchObject({
		actor: admin,
		after: { autoSyncEnabled: false, appreciationThresholdPercent: "2.25" },
	});
});
