import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ProductCatalogService } from "../src/products/product-catalog.service";
import { ProductConfigurationService } from "../src/products/product-configuration.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		database.port !== "55441" ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated product creation database required");

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	if (isOwnedTestDatabase())
		cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("product creation allocates durable codes atomically and keeps manual code permission independent", async () => {
	const actor = `product-create-${randomUUID()}`;
	const policy = await db.accessPolicy.findUniqueOrThrow({
		where: { id: WORKSPACE_ID },
	});
	const originalSequence = await db.productNumberSequence.findUnique({
		where: { organizationId: WORKSPACE_ID },
	});
	const service = new ProductCatalogService(db);
	const grants = [
		{ resource: "product", action: "read", scope: "all" },
		{ resource: "product", action: "create", scope: "all" },
	];
	const input = {
		mode: "create" as const,
		information: { name: actor, model: "Tube" },
	};
	try {
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: true },
		});
		await db.user.create({
			data: { id: actor, name: actor, email: `${actor}@example.test` },
		});
		await db.member.create({
			data: {
				id: actor,
				organizationId: WORKSPACE_ID,
				userId: actor,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessRole.create({ data: { id: actor, name: actor, grants } });
		await db.accessMember.create({ data: { userId: actor, roleIds: [actor] } });
		const first = await service.create(actor, input);
		expect(first.code).toMatch(/^\d{8}$/);
		expect(first.version).toBe(1);
		expect(first.organizationId).toBe(WORKSPACE_ID);
		expect(first.model).toBe("Tube");
		await db.productCatalogEntry.delete({ where: { id: first.id } });
		const occupiedCode = String(Number(first.code) + 2).padStart(8, "0");
		await db.productCatalogEntry.create({
			data: {
				organizationId: WORKSPACE_ID,
				code: occupiedCode,
				normalizedCode: occupiedCode,
				name: actor,
			},
		});
		const second = await service.create(actor, {
			...input,
			cost: { amount: "123.123456", currency: "USD" },
			customs: {
				hsCode: "0101210000",
				englishName: "Test",
				rebateRate: "13.000001",
			},
			logistics: {
				product: {
					length: "10",
					width: "20",
					height: "30",
					volume: "0.123456",
				},
				packaging: { productCount: "12" },
				carton: { grossWeight: "999999999999.123456" },
			},
		});
		expect(
			(await service.detail(actor, { id: second.id })).logistics,
		).toMatchObject({
			product: { volume: "0.123456", netWeight: null },
			packaging: { productCount: "12" },
			carton: { grossWeight: "999999999999.123456" },
		});
		expect((await service.detail(actor, { id: second.id })).cost).toEqual({
			amount: "123.123456",
			currency: "USD",
		});
		expect(Number(second.code)).toBe(Number(first.code) + 3);
		expect((await service.detail(actor, { id: second.id })).customs).toEqual({
			hsCode: "0101210000",
			englishName: "Test",
			chineseName: "",
			rebateRate: "13.000001",
			vatRate: null,
		});
		const parallel = await Promise.all([
			service.create(actor, input),
			service.create(actor, input),
		]);
		expect(new Set(parallel.map((row) => row.code)).size).toBe(2);
		expect(
			parallel.map((row) => Number(row.code)).sort((a, b) => a - b),
		).toEqual([Number(second.code) + 1, Number(second.code) + 2]);
		const manual = {
			...input,
			information: { name: actor, code: actor.toUpperCase() },
		};
		await expect(service.create(actor, manual)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					...grants,
					{ resource: "product", action: "edit_code_create", scope: "all" },
				],
			},
		});
		const named = await service.create(actor, manual);
		expect(named.normalizedCode).toBe(actor.toLowerCase());
		await expect(
			service.create(actor, {
				...manual,
				information: { name: actor, code: actor.toLowerCase() },
			}),
		).rejects.toThrow("产品编号已使用");
		const sequence = await db.productNumberSequence.findUniqueOrThrow({
			where: { organizationId: WORKSPACE_ID },
		});
		await expect(
			Promise.resolve(
				db.productNumberSequence.update({
					where: { organizationId: WORKSPACE_ID },
					data: { lastValue: -1 },
				}),
			),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productNumberSequence.update({
					where: { organizationId: WORKSPACE_ID },
					data: { lastValue: 100000000 },
				}),
			),
		).rejects.toThrow();
		const count = await db.productCatalogEntry.count({
			where: { name: actor },
		});
		const brokenAudit = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (
					callback: (tx: unknown) => Promise<unknown>,
					options: Parameters<typeof db.$transaction>[1],
				) =>
					target.$transaction(
						(tx) =>
							callback(
								new Proxy(tx, {
									get(transaction, property) {
										if (property !== "accessAudit")
											return Reflect.get(transaction, property);
										return {
											create: async () => {
												throw new Error(
													"Injected product create audit failure",
												);
											},
										};
									},
								}),
							),
						options,
					);
			},
		});
		await expect(
			new ProductCatalogService(brokenAudit).create(actor, input),
		).rejects.toThrow("Injected product create audit failure");
		expect(
			await db.productNumberSequence.findUniqueOrThrow({
				where: { organizationId: WORKSPACE_ID },
			}),
		).toEqual(sequence);
		expect(await db.productCatalogEntry.count({ where: { name: actor } })).toBe(
			count,
		);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "product.create" },
			}),
		).toBe(5);
		const specification = await db.productSpecification.create({
			data: {
				organizationId: WORKSPACE_ID,
				name: actor,
				normalizedName: actor,
				values: {
					create: [
						{ name: "Red", normalizedName: "red", position: 0 },
						{ name: "Blue", normalizedName: "blue", position: 1 },
					],
				},
			},
			include: { values: { orderBy: { position: "asc" } } },
		});
		const atomicInput = {
			mode: "create" as const,
			information: { name: `${actor}-atomic` },
			axes: [
				{
					specificationId: specification.id,
					specificationVersion: 1,
					valueIds: specification.values.map((value) => value.id),
				},
			],
		};
		await expect(
			service.create(actor, {
				...atomicInput,
				axes: atomicInput.axes.map((axis) => ({
					...axis,
					specificationVersion: 999,
				})),
			}),
		).rejects.toThrow("规格已更新");
		await expect(
			service.create(actor, {
				...atomicInput,
				axes: [11, 100].map((length, index) => ({
					specificationId: `too-many-${index}`,
					specificationVersion: 1,
					valueIds: Array.from(
						{ length },
						(_, position) => `value-${position}`,
					),
				})),
			}),
		).rejects.toThrow("超过1000");
		await expect(
			new ProductCatalogService(brokenAudit).create(actor, atomicInput),
		).rejects.toThrow("Injected product create audit failure");
		expect(
			await db.productCatalogEntry.count({
				where: { name: atomicInput.information.name },
			}),
		).toBe(0);
		expect(
			await db.productNumberSequence.findUniqueOrThrow({
				where: { organizationId: WORKSPACE_ID },
			}),
		).toEqual(sequence);
		expect(
			await db.productVariantSelection.count({
				where: { specificationId: specification.id },
			}),
		).toBe(0);
		const atomicProduct = await service.create(actor, atomicInput);
		expect(atomicProduct.version).toBe(1);
		expect(
			await db.productVariant.count({ where: { productId: atomicProduct.id } }),
		).toBe(2);
		expect(
			await db.productVariantSelection.count({
				where: { specificationId: specification.id },
			}),
		).toBe(2);
		expect(
			(await service.detail(actor, { id: atomicProduct.id })).variants.map(
				(variant) => variant.selections[0]?.value.name,
			),
		).toEqual(["Red", "Blue"]);
		const selectedVariant = await db.productVariant.findFirstOrThrow({
			where: { productId: atomicProduct.id },
			orderBy: { position: "asc" },
		});
		const bundleInput = {
			mode: "create" as const,
			information: { name: `${actor}-bundle` },
			pricing: {
				mode: "fixed" as const,
				currency: "USD",
				amount: "999999999999.123456",
			},
			children: [
				{
					kind: "product" as const,
					productId: second.id,
					productVersion: second.version,
				},
				{
					kind: "variant" as const,
					productId: atomicProduct.id,
					productVersion: atomicProduct.version,
					variantId: selectedVariant.id,
					variantVersion: selectedVariant.version,
				},
			],
		};
		const beforeBundleSequence =
			await db.productNumberSequence.findUniqueOrThrow({
				where: { organizationId: WORKSPACE_ID },
			});
		await expect(
			service.create(actor, {
				...bundleInput,
				children: [
					{ kind: "product", productId: second.id, productVersion: 999 },
				],
			}),
		).rejects.toThrow("子产品已更新");
		await expect(
			new ProductCatalogService(brokenAudit).create(actor, bundleInput),
		).rejects.toThrow("Injected product create audit failure");
		expect(
			await db.productCatalogEntry.count({
				where: { name: bundleInput.information.name },
			}),
		).toBe(0);
		expect(
			await db.productNumberSequence.findUniqueOrThrow({
				where: { organizationId: WORKSPACE_ID },
			}),
		).toEqual(beforeBundleSequence);
		await expect(
			service.create(actor, { ...bundleInput, axes: atomicInput.axes }),
		).rejects.toThrow("Cannot combine");
		const bundle = await service.create(actor, bundleInput);
		expect(bundle.isBundle).toBe(true);
		expect(bundle.version).toBe(1);
		const bundleAudit = await db.accessAudit.findFirstOrThrow({
			where: { actorId: actor, targetId: bundle.id, action: "product.create" },
		});
		expect(bundleAudit.after).toMatchObject({ childCount: 2, variantCount: 0 });
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					...grants,
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		await expect(
			new ProductConfigurationService(db).createVariants(actor, {
				productId: bundle.id,
				version: bundle.version,
				axes: atomicInput.axes,
			}),
		).rejects.toThrow("组合产品不能初始化规格");
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundle.id },
				})
			).version,
		).toBe(1);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					targetId: bundle.id,
					action: "product.variants.create",
				},
			}),
		).toBe(0);
		await db.accessRole.update({ where: { id: actor }, data: { grants } });
		const bundleItems = await db.productBundleItem.findMany({
			where: { bundleId: bundle.id },
			orderBy: { position: "asc" },
		});
		expect(bundleItems.map((item) => item.childProductId)).toEqual([
			second.id,
			atomicProduct.id,
		]);
		expect(bundleItems[1]?.childVariantId).toBe(selectedVariant.id);
		expect(bundleItems[0]?.costPriceSnapshot?.toString()).toBe("123.123456");
		expect(bundleItems[0]?.costCurrencySnapshot).toBe("USD");
		const bundleDetail = await service.detail(actor, { id: bundle.id });
		expect(bundleDetail.pricing).toMatchObject({
			mode: "fixed",
			currency: "USD",
			amount: "999999999999.123456",
		});
		const bundleList = await service.list(actor, { q: actor, kind: "bundle" });
		expect(bundleList.rows.map((row) => row.id)).toEqual([bundle.id]);
		const multipleList = await service.list(actor, {
			q: actor,
			kind: "multiple",
		});
		expect(multipleList.rows.map((row) => row.id)).toEqual([atomicProduct.id]);
		expect(multipleList.rows[0]?._count.variants).toBe(2);
		const plainList = await service.list(actor, { q: actor, kind: "plain" });
		expect(
			plainList.rows.every((row) => !row.isBundle && row._count.variants === 0),
		).toBe(true);
		const childList = await service.list(actor, { q: actor, kind: "children" });
		expect(childList.rows.some((row) => row.id === bundle.id)).toBe(false);
		expect(bundleDetail.isBundle).toBe(true);
		expect(bundleDetail.bundleItems.map((item) => item.childProductId)).toEqual(
			[second.id, atomicProduct.id],
		);
		expect(bundleDetail.bundleItems[0]).not.toHaveProperty("organizationId");
		expect(
			bundleDetail.bundleItems[1]?.variant?.selections[0]?.value.name,
		).toBe("Red");
		expect(
			await db.productVariant.count({ where: { productId: bundle.id } }),
		).toBe(0);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					...grants,
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		await service.update(actor, {
			mode: "update",
			id: second.id,
			version: second.version,
			information: { name: second.name },
			cost: { amount: "7.000001", currency: "CNY" },
		});
		expect((await service.detail(actor, { id: second.id })).cost).toEqual({
			amount: "7.000001",
			currency: "CNY",
		});
		expect(
			(await service.detail(actor, { id: bundle.id })).bundleItems[0]
				?.costPriceSnapshot,
		).toBe("123.123456");
		await service.update(actor, {
			mode: "update",
			id: second.id,
			version: 2,
			information: { name: second.name },
		});
		expect(
			(await service.detail(actor, { id: second.id })).cost?.currency,
		).toBe("CNY");
		await expect(
			service.update(actor, {
				mode: "update",
				id: second.id,
				version: 2,
				information: { name: second.name },
				cost: null,
			}),
		).rejects.toThrow("产品已更新");
		await service.update(actor, {
			mode: "update",
			id: second.id,
			version: 3,
			information: { name: second.name },
			cost: null,
		});
		expect((await service.detail(actor, { id: second.id })).cost).toBeNull();
		const priceUpdate = {
			mode: "update" as const,
			id: bundle.id,
			version: 1,
			information: { name: bundle.name },
			pricing: {
				mode: "range" as const,
				currency: "EUR",
				minimum: "1.123456",
				maximum: "3.654321",
			},
		};
		await expect(
			new ProductCatalogService(brokenAudit).update(actor, priceUpdate),
		).rejects.toThrow("Injected product create audit failure");
		expect((await service.detail(actor, { id: bundle.id })).pricing?.mode).toBe(
			"fixed",
		);
		await service.update(actor, priceUpdate);
		expect(
			(await service.detail(actor, { id: bundle.id })).pricing,
		).toMatchObject(priceUpdate.pricing);
		await expect(
			service.update(actor, { ...priceUpdate, pricing: null }),
		).rejects.toThrow("产品已更新");
		await service.update(actor, {
			mode: "update",
			id: bundle.id,
			version: 2,
			information: { name: bundle.name },
		});
		expect(
			(await service.detail(actor, { id: bundle.id })).pricing,
		).toMatchObject(priceUpdate.pricing);
		await service.update(actor, {
			mode: "update",
			id: bundle.id,
			version: 3,
			information: { name: bundle.name },
			pricing: null,
		});
		expect((await service.detail(actor, { id: bundle.id })).pricing).toBeNull();
		const logisticsUpdate = {
			customs: { hsCode: "000001", vatRate: "0.000001" },
			mode: "update" as const,
			id: bundle.id,
			version: 4,
			information: { name: bundle.name },
			logistics: { product: { volume: "0.0066" }, packaging: {}, carton: {} },
		};
		await expect(
			new ProductCatalogService(brokenAudit).update(actor, logisticsUpdate),
		).rejects.toThrow("Injected product create audit failure");
		expect(
			(await service.detail(actor, { id: bundle.id })).logistics,
		).toBeNull();
		await service.update(actor, logisticsUpdate);
		const customsAfterSave = (await service.detail(actor, { id: bundle.id }))
			.customs;
		expect(
			(await service.detail(actor, { id: bundle.id })).customs,
		).toMatchObject(logisticsUpdate.customs);
		expect(
			(await service.detail(actor, { id: bundle.id })).logistics?.product
				.volume,
		).toBe("0.0066");
		await expect(
			service.update(actor, {
				...logisticsUpdate,
				logistics: null,
				customs: null,
			}),
		).rejects.toThrow("产品已更新");
		await service.update(actor, {
			mode: "update",
			id: bundle.id,
			version: 5,
			information: { name: bundle.name },
		});
		expect((await service.detail(actor, { id: bundle.id })).customs).toEqual(
			customsAfterSave,
		);
		expect(
			(await service.detail(actor, { id: bundle.id })).logistics?.product
				.volume,
		).toBe("0.0066");
		await service.update(actor, {
			mode: "update",
			id: bundle.id,
			version: 6,
			information: { name: bundle.name },
			logistics: null,
			customs: null,
		});
		expect((await service.detail(actor, { id: bundle.id })).customs).toBeNull();
		expect(
			(await service.detail(actor, { id: bundle.id })).logistics,
		).toBeNull();
		await db.accessRole.update({ where: { id: actor }, data: { grants } });
		await db.productNumberSequence.update({
			where: { organizationId: WORKSPACE_ID },
			data: { lastValue: 99999999 },
		});
		await expect(service.create(actor, input)).rejects.toThrow(
			"产品自动编号已用完",
		);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "edit_code_create", scope: "all" },
				],
			},
		});
		await expect(service.create(actor, manual)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		await expect(
			service.update(actor, { ...logisticsUpdate, version: 7 }),
		).rejects.toThrow("没有执行此产品操作的权限");
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundle.id },
				})
			).customs,
		).toBeNull();
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundle.id },
				})
			).logistics,
		).toBeNull();
		await expect(service.create(actor, bundleInput)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await expect(service.create(actor, input)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		await expect(service.create(actor, input)).rejects.toThrow("停用");
	} finally {
		await db.$transaction(async (tx) => {
			await tx.productCatalogEntry.deleteMany({
				where: { name: { startsWith: actor }, isBundle: true },
			});
			await tx.productCatalogEntry.deleteMany({
				where: { name: { startsWith: actor } },
			});
			await tx.productSpecification.deleteMany({ where: { name: actor } });
			await tx.accessAudit.deleteMany({ where: { actorId: actor } });
			await tx.accessMember.deleteMany({ where: { userId: actor } });
			await tx.accessRole.deleteMany({ where: { id: actor } });
			await tx.user.deleteMany({ where: { id: actor } });
			if (originalSequence)
				await tx.productNumberSequence.update({
					where: { organizationId: WORKSPACE_ID },
					data: { lastValue: originalSequence.lastValue },
				});
			else
				await tx.productNumberSequence.deleteMany({
					where: { organizationId: WORKSPACE_ID },
				});
			await tx.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: policy.enabled },
			});
		});
	}
});
