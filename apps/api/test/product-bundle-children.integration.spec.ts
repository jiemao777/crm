import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { resolveProductBundleChildren } from "../src/products/product-bundle-children";
import { persistProductBundleItems } from "../src/products/product-bundle-persistence";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		database.port !== "55441" ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated bundle database required");

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	if (isOwnedTestDatabase())
		cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("bundle child resolution checks live storage and preserves exact costs", async () => {
	const prefix = `bundle-${randomUUID()}`;
	const other = `${prefix}-organization`;
	try {
		await db.organization.create({
			data: { id: other, name: other, slug: other, createdAt: new Date() },
		});
		const plain = await db.productCatalogEntry.create({
			data: {
				organizationId: WORKSPACE_ID,
				code: prefix,
				normalizedCode: prefix,
				name: prefix,
			},
		});
		const multiple = await db.productCatalogEntry.create({
			data: {
				organizationId: WORKSPACE_ID,
				code: `${prefix}-multi`,
				normalizedCode: `${prefix}-multi`,
				name: prefix,
			},
		});
		const foreign = await db.productCatalogEntry.create({
			data: {
				organizationId: other,
				code: prefix,
				normalizedCode: prefix,
				name: prefix,
			},
		});
		const variant = await db.productVariant.create({
			data: {
				organizationId: WORKSPACE_ID,
				productId: multiple.id,
				combinationKey: "a".repeat(64),
				position: 0,
				costPrice: "123.123456",
				costCurrency: "USD",
			},
		});
		const plainChild = {
			kind: "product" as const,
			productId: plain.id,
			productVersion: 1,
		};
		const variantChild = {
			kind: "variant" as const,
			productId: multiple.id,
			productVersion: 1,
			variantId: variant.id,
			variantVersion: 1,
		};
		const resolve = (
			children: Parameters<typeof resolveProductBundleChildren>[1],
		) => db.$transaction((tx) => resolveProductBundleChildren(tx, children));
		const result = await resolve([variantChild, plainChild]);
		expect(result.map((child) => child.productId)).toEqual([
			multiple.id,
			plain.id,
		]);
		expect(result[0]?.costPrice).toBe("123.123456");
		expect(result[0]?.costCurrency).toBe("USD");
		const bundle = await db.productCatalogEntry.create({
			data: {
				organizationId: WORKSPACE_ID,
				code: `${prefix}-bundle`,
				normalizedCode: `${prefix}-bundle`,
				name: prefix,
				isBundle: true,
			},
		});
		await expect(
			db.$transaction(async (tx) => {
				await persistProductBundleItems(tx, bundle.id, [
					variantChild,
					plainChild,
				]);
				throw new Error("Audit failed");
			}),
		).rejects.toThrow("Audit failed");
		expect(
			await db.productBundleItem.count({ where: { bundleId: bundle.id } }),
		).toBe(0);
		const items = await db.$transaction((tx) =>
			persistProductBundleItems(tx, bundle.id, [variantChild, plainChild]),
		);
		expect(items.map((item) => item.position)).toEqual([0, 1]);
		const stored = await db.productBundleItem.findFirstOrThrow({
			where: { bundleId: bundle.id, position: 0 },
		});
		expect(stored.costPriceSnapshot?.toString()).toBe("123.123456");
		await expect(
			db.$transaction((tx) =>
				persistProductBundleItems(tx, bundle.id, [plainChild]),
			),
		).rejects.toThrow("再次初始化");
		await expect(
			resolve([{ ...plainChild, productVersion: 0 }]),
		).rejects.toThrow();
		await db.productCatalogEntry.delete({ where: { id: bundle.id } });
		expect(
			await db.productBundleItem.count({ where: { bundleId: bundle.id } }),
		).toBe(0);
		await expect(
			resolve([{ ...plainChild, productVersion: 2 }]),
		).rejects.toThrow("已更新");
		await expect(
			resolve([{ ...plainChild, productId: foreign.id }]),
		).rejects.toThrow("不存在");
		await expect(
			resolve([{ ...plainChild, productId: multiple.id }]),
		).rejects.toThrow("具体规格");
		await expect(
			resolve([{ ...variantChild, productId: plain.id }]),
		).rejects.toThrow("不属于");
		await expect(
			resolve([{ ...variantChild, variantVersion: 2 }]),
		).rejects.toThrow("已更新");
		await db.productVariant.update({
			where: { id: variant.id },
			data: { enabled: false },
		});
		await expect(resolve([variantChild])).rejects.toThrow("停用");
		await db.productCatalogEntry.update({
			where: { id: plain.id },
			data: { isBundle: true },
		});
		await expect(resolve([plainChild])).rejects.toThrow("不能作为子产品");
	} finally {
		await db.productCatalogEntry.deleteMany({
			where: { name: prefix, isBundle: true },
		});
		await db.productCatalogEntry.deleteMany({ where: { name: prefix } });
		await db.organization.deleteMany({ where: { id: other } });
	}
});
