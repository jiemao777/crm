import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { persistProductPricing } from "../src/products/product-pricing-persistence";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		database.port !== "55441" ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated pricing database required");

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	if (isOwnedTestDatabase())
		cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("pricing storage keeps exact values and replaces tiers atomically", async () => {
	const id = `pricing-${randomUUID()}`;
	try {
		await db.productCatalogEntry.create({
			data: {
				id,
				organizationId: WORKSPACE_ID,
				code: id,
				normalizedCode: id,
				name: id,
			},
		});
		const tiered = {
			mode: "tiered" as const,
			currency: "USD",
			minimumOrderQuantity: "0.000001",
			tiers: [
				{ minimumQuantity: "1", amount: "999999999999.123456" },
				{ minimumQuantity: "10", amount: "12.000001" },
			],
		};
		const saved = await db.$transaction((tx) =>
			persistProductPricing(tx, id, tiered),
		);
		expect(saved?.tiers.map((tier) => tier.amount.toString())).toEqual([
			"999999999999.123456",
			"12.000001",
		]);
		expect(saved?.minimumOrderQuantity?.toString()).toBe("0.000001");
		await expect(
			db.$transaction(async (tx) => {
				await persistProductPricing(tx, id, {
					mode: "fixed",
					currency: "CNY",
					amount: "3",
				});
				throw new Error("Injected audit failure");
			}),
		).rejects.toThrow("Injected audit failure");
		expect(
			(await db.productPricing.findUniqueOrThrow({ where: { productId: id } }))
				.mode,
		).toBe("tiered");
		expect(await db.productPriceTier.count({ where: { productId: id } })).toBe(
			2,
		);
		await db.$transaction((tx) =>
			persistProductPricing(tx, id, {
				mode: "range",
				currency: "EUR",
				minimum: "1.123456",
				maximum: "2.123456",
			}),
		);
		expect(await db.productPriceTier.count({ where: { productId: id } })).toBe(
			0,
		);
		const range = await db.productPricing.findUniqueOrThrow({
			where: { productId: id },
		});
		expect(range.minimum?.toString()).toBe("1.123456");
		expect(range.maximum?.toString()).toBe("2.123456");
		expect(range.amount).toBeNull();
		await expect(
			db.$transaction((tx) =>
				persistProductPricing(tx, id, {
					mode: "range",
					currency: "USD",
					minimum: "3",
					maximum: "2",
				}),
			),
		).rejects.toThrow();
		expect(
			(await db.productPricing.findUniqueOrThrow({ where: { productId: id } }))
				.currency,
		).toBe("EUR");
		await db.$transaction((tx) => persistProductPricing(tx, id, null));
		expect(await db.productPricing.count({ where: { productId: id } })).toBe(0);
		await db.$transaction((tx) => persistProductPricing(tx, id, tiered));
		await db.productCatalogEntry.delete({ where: { id } });
		expect(await db.productPriceTier.count({ where: { productId: id } })).toBe(
			0,
		);
		expect(await db.productPricing.count({ where: { productId: id } })).toBe(0);
	} finally {
		await db.productCatalogEntry.deleteMany({ where: { id } });
	}
});
