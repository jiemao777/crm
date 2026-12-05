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
	throw new Error("Dedicated product configuration database required");

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	if (isOwnedTestDatabase())
		cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("product configuration requires manage and saves ordered values with transactional audit", async () => {
	const actor = `product-config-${randomUUID()}`;
	const other = `${actor}-other`;
	const policy = await db.accessPolicy.findUniqueOrThrow({
		where: { id: WORKSPACE_ID },
	});
	const service = new ProductConfigurationService(db);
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
		await db.accessRole.create({
			data: {
				id: actor,
				name: actor,
				grants: [{ resource: "product", action: "manage", scope: "all" }],
			},
		});
		await db.accessMember.create({ data: { userId: actor, roleIds: [actor] } });
		const first = await service.createSpecificationGroup(actor, {
			name: `${actor}-a`,
		});
		const second = await service.createSpecificationGroup(actor, {
			name: `${actor}-b`,
		});
		expect((await service.specificationGroups(actor, { q: actor })).total).toBe(
			2,
		);
		await expect(
			service.createSpecificationGroup(actor, { name: `${actor}-A` }),
		).rejects.toThrow("名称已使用");
		await db.organization.create({
			data: { id: other, name: other, slug: other, createdAt: new Date() },
		});
		const foreign = await db.productSpecificationGroup.create({
			data: { organizationId: other, name: actor, normalizedName: actor },
		});
		const saved = await service.createSpecification(actor, {
			name: actor,
			groupId: first.id,
			values: [" Red ", "Blue"],
		});
		expect(saved.values.map((value) => value.name)).toEqual(["Red", "Blue"]);
		expect(saved.group?.id).toBe(first.id);
		expect(saved).not.toHaveProperty("organizationId");
		await expect(
			service.createSpecification(actor, {
				name: actor.toUpperCase(),
				groupId: second.id,
				values: ["Small"],
			}),
		).rejects.toThrow("规格类型或分组名称已使用");
		await expect(
			service.createSpecification(actor, {
				name: `${actor}-foreign`,
				groupId: foreign.id,
				values: ["Small"],
			}),
		).rejects.toThrow("规格分组不存在");
		await expect(
			service.createSpecification(actor, {
				name: `${actor}-duplicate`,
				values: ["Red", "RED"],
			}),
		).rejects.toThrow("规格值不能重复");
		const ungrouped = await service.createSpecification(actor, {
			name: `${actor}-ungrouped`,
			values: ["Small"],
		});
		expect(ungrouped.group).toBeNull();
		const axes = [
			{
				specificationId: saved.id,
				valueIds: saved.values.map((value) => value.id),
			},
			{
				specificationId: ungrouped.id,
				valueIds: ungrouped.values.map((value) => value.id),
			},
		];
		await expect(service.previewVariants(actor, { axes })).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "create", scope: "all" },
				],
			},
		});
		const preview = await service.previewVariants(actor, { axes });
		expect(preview.total).toBe(2);
		expect(
			preview.rows.map((row) => row.map((value) => value.valueName)),
		).toEqual([
			["Red", "Small"],
			["Blue", "Small"],
		]);
		expect(preview.rows[0]?.[0]?.specificationVersion).toBe(1);
		await expect(
			service.previewVariants(actor, {
				axes: [
					{
						specificationId: saved.id,
						valueIds: ungrouped.values.map((value) => value.id),
					},
				],
			}),
		).rejects.toThrow("规格或规格值不存在");
		await expect(
			service.previewVariants(actor, {
				axes: [{ specificationId: "missing", valueIds: ["missing"] }],
			}),
		).rejects.toThrow("规格或规格值不存在");
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [{ resource: "product", action: "manage", scope: "all" }],
			},
		});
		expect((await service.specifications(actor, { q: actor })).total).toBe(2);
		expect(
			(await service.specifications(actor, { q: actor, page: 3, pageSize: 1 }))
				.rows,
		).toEqual([]);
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
												throw new Error("Injected specification audit failure");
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
			new ProductConfigurationService(brokenAudit).createSpecification(actor, {
				name: `${actor}-rollback`,
				values: ["Small", "Large"],
			}),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			await db.productSpecification.count({
				where: { name: `${actor}-rollback` },
			}),
		).toBe(0);
		expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(4);
		const renamed = await service.updateSpecificationGroup(actor, {
			id: first.id,
			version: 1,
			name: `${actor}-renamed`,
		});
		expect(renamed.version).toBe(2);
		expect(
			(await service.specifications(actor, { q: actor })).rows.find(
				(row) => row.id === saved.id,
			)?.group?.name,
		).toBe(renamed.name);
		await expect(
			service.updateSpecificationGroup(actor, {
				id: first.id,
				version: 1,
				name: `${actor}-stale`,
			}),
		).rejects.toThrow("规格分组已更新");
		await expect(
			service.deleteSpecificationGroup(actor, { id: first.id, version: 2 }),
		).rejects.toThrow("仍有规格");
		await expect(
			service.updateSpecificationGroup(actor, {
				id: foreign.id,
				version: 1,
				name: actor,
			}),
		).rejects.toThrow("规格分组不存在");
		await expect(
			service.deleteSpecificationGroup(actor, { id: foreign.id, version: 1 }),
		).rejects.toThrow("规格分组不存在");
		await expect(
			service.updateSpecificationGroup(actor, {
				id: second.id,
				version: 1,
				name: renamed.name.toUpperCase(),
			}),
		).rejects.toThrow("名称已使用");
		const failing = new ProductConfigurationService(brokenAudit);
		await expect(
			failing.updateSpecificationGroup(actor, {
				id: first.id,
				version: 2,
				name: `${actor}-rollback-group`,
			}),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			await db.productSpecificationGroup.findUnique({
				where: { id: first.id },
				select: { id: true, name: true, version: true },
			}),
		).toEqual(renamed);
		await expect(
			failing.deleteSpecificationGroup(actor, { id: second.id, version: 1 }),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			await db.productSpecificationGroup.count({ where: { id: second.id } }),
		).toBe(1);
		expect(
			(
				await service.deleteSpecificationGroup(actor, {
					id: second.id,
					version: 1,
				})
			).id,
		).toBe(second.id);
		const parallel = await Promise.allSettled([
			service.updateSpecificationGroup(actor, {
				id: first.id,
				version: 2,
				name: `${actor}-parallel-a`,
			}),
			service.updateSpecificationGroup(actor, {
				id: first.id,
				version: 2,
				name: `${actor}-parallel-b`,
			}),
		]);
		expect(
			parallel.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			parallel.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(7);
		const edited = await service.updateSpecification(actor, {
			id: saved.id,
			version: 1,
			name: `${actor}-edited`,
			groupId: null,
		});
		expect(edited.version).toBe(2);
		expect(edited.group).toBeNull();
		expect(edited.values).toEqual(saved.values);
		await expect(
			service.updateSpecification(actor, {
				id: saved.id,
				version: 1,
				name: actor,
				groupId: null,
			}),
		).rejects.toThrow("规格已更新");
		await expect(
			service.updateSpecification(actor, {
				id: saved.id,
				version: 2,
				name: actor,
				groupId: foreign.id,
			}),
		).rejects.toThrow("规格分组不存在");
		await expect(
			service.updateSpecification(actor, {
				id: saved.id,
				version: 2,
				name: ungrouped.name.toUpperCase(),
				groupId: null,
			}),
		).rejects.toThrow("名称已使用");
		await expect(
			new ProductConfigurationService(brokenAudit).updateSpecification(actor, {
				id: saved.id,
				version: 2,
				name: actor,
				groupId: first.id,
			}),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			(
				await db.productSpecification.findUniqueOrThrow({
					where: { id: saved.id },
				})
			).version,
		).toBe(2);
		const moved = await service.updateSpecification(actor, {
			id: saved.id,
			version: 2,
			name: edited.name,
			groupId: first.id,
		});
		expect(moved.group?.id).toBe(first.id);
		expect(moved.values).toEqual(saved.values);
		expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(9);
		const valueId = saved.values[0]?.id;
		if (!valueId) throw new Error("Fixture specification value missing");
		const valueInput = { id: saved.id, version: 3, valueId, name: "Crimson" };
		const changedValue = await service.updateSpecificationValue(
			actor,
			valueInput,
		);
		expect(changedValue.specification.version).toBe(4);
		expect(changedValue.value).toEqual({
			id: valueId,
			name: "Crimson",
			position: 0,
		});
		await expect(
			service.updateSpecificationValue(actor, valueInput),
		).rejects.toThrow("规格已更新");
		await expect(
			service.updateSpecificationValue(actor, {
				...valueInput,
				version: 4,
				valueId: ungrouped.values[0]?.id ?? "missing",
			}),
		).rejects.toThrow("规格值不存在");
		await expect(
			service.updateSpecificationValue(actor, {
				...valueInput,
				version: 4,
				name: "BLUE",
			}),
		).rejects.toThrow("已使用");
		await expect(
			new ProductConfigurationService(brokenAudit).updateSpecificationValue(
				actor,
				{ ...valueInput, version: 4, name: "Scarlet" },
			),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			(
				await db.productSpecification.findUniqueOrThrow({
					where: { id: saved.id },
				})
			).version,
		).toBe(4);
		expect(
			(
				await db.productSpecificationValue.findUniqueOrThrow({
					where: { id: valueId },
				})
			).name,
		).toBe("Crimson");
		expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(10);
		const appended = await service.createSpecificationValue(actor, {
			id: saved.id,
			version: 4,
			name: "Green",
		});
		expect(appended.specification.version).toBe(5);
		expect(appended.value.position).toBe(2);
		expect(
			(
				await db.productSpecificationValue.findUniqueOrThrow({
					where: { id: valueId },
				})
			).name,
		).toBe("Crimson");
		await expect(
			service.createSpecificationValue(actor, {
				id: saved.id,
				version: 4,
				name: "Yellow",
			}),
		).rejects.toThrow("规格已更新");
		await expect(
			service.createSpecificationValue(actor, {
				id: saved.id,
				version: 5,
				name: "GREEN",
			}),
		).rejects.toThrow("已使用");
		await expect(
			new ProductConfigurationService(brokenAudit).createSpecificationValue(
				actor,
				{ id: saved.id, version: 5, name: "Yellow" },
			),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			(
				await db.productSpecification.findUniqueOrThrow({
					where: { id: saved.id },
				})
			).version,
		).toBe(5);
		expect(
			await db.productSpecificationValue.count({
				where: { specificationId: saved.id },
			}),
		).toBe(3);
		const blueId = saved.values[1]?.id;
		if (!blueId) throw new Error("Blue fixture missing");
		const deletion = { id: saved.id, version: 5, valueId: blueId };
		await expect(
			new ProductConfigurationService(brokenAudit).deleteSpecificationValue(
				actor,
				deletion,
			),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			await db.productSpecificationValue.count({
				where: { specificationId: saved.id },
			}),
		).toBe(3);
		const deleted = await service.deleteSpecificationValue(actor, deletion);
		expect(deleted.specification.version).toBe(6);
		expect(
			await db.productSpecificationValue.findUnique({ where: { id: blueId } }),
		).toBeNull();
		expect(
			(
				await db.productSpecificationValue.findUniqueOrThrow({
					where: { id: appended.value.id },
				})
			).position,
		).toBe(1);
		await expect(
			service.deleteSpecificationValue(actor, deletion),
		).rejects.toThrow("规格已更新");
		await service.deleteSpecificationValue(actor, {
			id: saved.id,
			version: 6,
			valueId: appended.value.id,
		});
		await expect(
			service.deleteSpecificationValue(actor, {
				id: saved.id,
				version: 7,
				valueId,
			}),
		).rejects.toThrow("至少保留一个");
		await expect(
			service.deleteSpecificationValue(actor, {
				id: saved.id,
				version: 7,
				valueId: ungrouped.values[0]?.id ?? "missing",
			}),
		).rejects.toThrow("规格值不存在");
		await db.productSpecificationValue.createMany({
			data: Array.from({ length: 199 }, (_, index) => ({
				specificationId: ungrouped.id,
				name: `Value ${index}`,
				normalizedName: `value ${index}`,
				position: index + 1,
			})),
		});
		await expect(
			service.createSpecificationValue(actor, {
				id: ungrouped.id,
				version: 1,
				name: "Overflow",
			}),
		).rejects.toThrow("数量上限");
		await expect(
			new ProductConfigurationService(brokenAudit).deleteSpecification(actor, {
				id: ungrouped.id,
				version: 1,
			}),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			await db.productSpecificationValue.count({
				where: { specificationId: ungrouped.id },
			}),
		).toBe(200);
		await expect(
			service.deleteSpecification(actor, { id: saved.id, version: 6 }),
		).rejects.toThrow("规格已更新");
		await expect(
			service.deleteSpecification(actor, {
				id: "missing-specification",
				version: 1,
			}),
		).rejects.toThrow("规格不存在");
		expect(
			(
				await service.deleteSpecification(actor, {
					id: ungrouped.id,
					version: 1,
				})
			).id,
		).toBe(ungrouped.id);
		expect(
			await db.productSpecificationValue.count({
				where: { specificationId: ungrouped.id },
			}),
		).toBe(0);
		const variantProduct = await db.productCatalogEntry.create({
			data: {
				organizationId: WORKSPACE_ID,
				name: `${actor}-variants`,
				code: actor,
				normalizedCode: actor,
			},
		});
		const variantSpecification = await db.productSpecification.create({
			data: {
				organizationId: WORKSPACE_ID,
				name: `${actor}-variant-size`,
				normalizedName: `${actor}-variant-size`,
				values: {
					create: [
						{ name: "Small", normalizedName: "small", position: 0 },
						{ name: "Large", normalizedName: "large", position: 1 },
					],
				},
			},
			include: { values: { orderBy: { position: "asc" } } },
		});
		const variantsInput = {
			productId: variantProduct.id,
			version: 1,
			axes: [
				{
					specificationId: saved.id,
					specificationVersion: 7,
					valueIds: [valueId],
				},
				{
					specificationId: variantSpecification.id,
					specificationVersion: 1,
					valueIds: variantSpecification.values.map((value) => value.id),
				},
			],
		};
		await expect(service.createVariants(actor, variantsInput)).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		await expect(
			service.createVariants(actor, {
				...variantsInput,
				axes: variantsInput.axes.map((axis) => ({
					...axis,
					specificationVersion: 99,
				})),
			}),
		).rejects.toThrow("规格已更新");
		await expect(
			new ProductConfigurationService(brokenAudit).createVariants(
				actor,
				variantsInput,
			),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			await db.productVariant.count({
				where: { productId: variantProduct.id },
			}),
		).toBe(0);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: variantProduct.id },
				})
			).version,
		).toBe(1);
		const variants = await service.createVariants(actor, variantsInput);
		expect(variants.rows).toHaveLength(2);
		expect(variants.version).toBe(2);
		expect(
			await db.productVariantSelection.count({
				where: { variantId: { in: variants.rows.map((row) => row.id) } },
			}),
		).toBe(4);
		await expect(service.createVariants(actor, variantsInput)).rejects.toThrow(
			"产品已更新",
		);
		await expect(
			service.createVariants(actor, { ...variantsInput, version: 2 }),
		).rejects.toThrow("已有规格明细");
		const firstVariant = variants.rows[0];
		if (!firstVariant) throw new Error("Variant fixture missing");
		const disableVariant = {
			productId: variantProduct.id,
			productVersion: 2,
			id: firstVariant.id,
			version: 1,
			enabled: false,
		};
		await expect(
			new ProductConfigurationService(brokenAudit).updateVariant(
				actor,
				disableVariant,
			),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			(
				await db.productVariant.findUniqueOrThrow({
					where: { id: firstVariant.id },
				})
			).enabled,
		).toBe(true);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: variantProduct.id },
				})
			).version,
		).toBe(2);
		await expect(
			service.updateVariant(actor, {
				...disableVariant,
				id: "missing-variant",
			}),
		).rejects.toThrow("规格明细不存在");
		await expect(
			service.updateVariant(actor, { ...disableVariant, version: 999 }),
		).rejects.toThrow("规格明细已更新");
		expect(await service.updateVariant(actor, disableVariant)).toEqual({
			id: firstVariant.id,
			enabled: false,
			version: 2,
			productVersion: 3,
		});
		await expect(service.updateVariant(actor, disableVariant)).rejects.toThrow(
			"产品已更新",
		);
		expect(
			await service.updateVariant(actor, {
				...disableVariant,
				version: 2,
				productVersion: 3,
			}),
		).toEqual({
			id: firstVariant.id,
			enabled: false,
			version: 2,
			productVersion: 3,
		});
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: [{ resource: "product", action: "read", scope: "all" }] },
		});
		await expect(
			service.updateVariant(actor, {
				...disableVariant,
				version: 2,
				productVersion: 3,
				enabled: true,
			}),
		).rejects.toThrow("没有执行此产品操作的权限");
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		const detailsInput = {
			productId: variantProduct.id,
			productVersion: 3,
			id: firstVariant.id,
			version: 2,
			notes: "规格备注",
			description: "规格描述",
			cost: { amount: "123456789012.123456", currency: "USD" },
		};
		await expect(
			new ProductConfigurationService(brokenAudit).updateVariant(
				actor,
				detailsInput,
			),
		).rejects.toThrow("Injected specification audit failure");
		expect(
			(
				await db.productVariant.findUniqueOrThrow({
					where: { id: firstVariant.id },
				})
			).notes,
		).toBe("");
		expect((await service.updateVariant(actor, detailsInput)).version).toBe(3);
		const detailRow = (
			await new ProductCatalogService(db).detail(actor, {
				id: variantProduct.id,
			})
		).variants.find((row) => row.id === firstVariant.id);
		expect(detailRow?.notes).toBe("规格备注");
		expect(detailRow?.description).toBe("规格描述");
		expect(detailRow?.costPrice).toBe("123456789012.123456");
		expect(detailRow?.costCurrency).toBe("USD");
		expect(detailRow?.enabled).toBe(false);
		await expect(
			service.updateVariant(actor, {
				...detailsInput,
				productVersion: 4,
				version: 3,
				cost: { amount: "-1", currency: "USD" },
			}),
		).rejects.toThrow();
		await expect(
			service.updateVariant(actor, {
				...detailsInput,
				productVersion: 4,
				version: 3,
				cost: { amount: "1.1234567", currency: "USD" },
			}),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productVariant.update({
					where: { id: firstVariant.id },
					data: { costPrice: -1 },
				}),
			),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productVariant.update({
					where: { id: firstVariant.id },
					data: { costCurrency: null },
				}),
			),
		).rejects.toThrow();
		expect(
			(
				await service.updateVariant(actor, {
					productId: variantProduct.id,
					productVersion: 4,
					id: firstVariant.id,
					version: 3,
					cost: null,
				})
			).version,
		).toBe(4);
		const clearedCost = await db.productVariant.findUniqueOrThrow({
			where: { id: firstVariant.id },
		});
		expect(clearedCost.costPrice).toBeNull();
		expect(clearedCost.costCurrency).toBeNull();
		expect(clearedCost.notes).toBe("规格备注");
		await db.productCatalogEntry.delete({ where: { id: variantProduct.id } });
		const boundaryProduct = await db.productCatalogEntry.create({
			data: {
				organizationId: WORKSPACE_ID,
				name: `${actor}-boundary`,
				code: `${actor}-boundary`,
				normalizedCode: `${actor}-boundary`,
			},
		});
		const boundaryAxes = [];
		for (let axisIndex = 0; axisIndex < 32; axisIndex++) {
			const count = axisIndex === 0 ? 11 : axisIndex === 1 ? 100 : 1;
			const specification = await db.productSpecification.create({
				data: {
					organizationId: WORKSPACE_ID,
					name: `${actor}-boundary-${axisIndex}`,
					normalizedName: `${actor}-boundary-${axisIndex}`,
					values: {
						create: Array.from({ length: count }, (_, position) => ({
							name: `Value ${position}`,
							normalizedName: `value ${position}`,
							position,
						})),
					},
				},
				include: { values: { orderBy: { position: "asc" } } },
			});
			boundaryAxes.push({
				specificationId: specification.id,
				specificationVersion: 1,
				valueIds: specification.values.map((value) => value.id),
			});
		}
		await expect(
			service.createVariants(actor, {
				productId: boundaryProduct.id,
				version: 1,
				axes: boundaryAxes,
			}),
		).rejects.toThrow("超过1000");
		expect(
			await db.productVariant.count({
				where: { productId: boundaryProduct.id },
			}),
		).toBe(0);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: boundaryProduct.id },
				})
			).version,
		).toBe(1);
		const boundary = await service.createVariants(actor, {
			productId: boundaryProduct.id,
			version: 1,
			axes: boundaryAxes.map((axis, index) => ({
				...axis,
				valueIds: index === 0 ? axis.valueIds.slice(0, 10) : axis.valueIds,
			})),
		});
		expect(boundary.rows).toHaveLength(1000);
		expect(new Set(boundary.rows.map((row) => row.id)).size).toBe(1000);
		expect(
			await db.productVariantSelection.count({
				where: { variant: { productId: boundaryProduct.id } },
			}),
		).toBe(32000);
		const boundaryDetail = await new ProductCatalogService(db).detail(actor, {
			id: boundaryProduct.id,
		});
		expect(boundaryDetail.variants).toHaveLength(1000);
		expect(
			boundaryDetail.variants.every(
				(row, index) => row.position === index && row.selections.length === 32,
			),
		).toBe(true);
		await db.productCatalogEntry.delete({ where: { id: boundaryProduct.id } });
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "create", scope: "all" },
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		await expect(service.specifications(actor, {})).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		const options = await service.specificationOptions(actor, {
			q: actor,
			pageSize: 100,
		});
		expect(options.rows.some((row) => row.id === saved.id)).toBe(true);
		expect(options.rows.every((row) => row.name.startsWith(actor))).toBe(true);
		expect(options.rows.find((row) => row.id === saved.id)?.version).toBe(7);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		await expect(service.specificationOptions(actor, {})).rejects.toThrow(
			"没有执行此产品操作的权限",
		);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "create", scope: "all" },
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		await expect(
			service.deleteSpecification(actor, { id: saved.id, version: 7 }),
		).rejects.toThrow("没有执行此产品操作的权限");
		await expect(
			service.updateSpecificationValue(actor, { ...valueInput, version: 4 }),
		).rejects.toThrow("没有执行此产品操作的权限");
		await expect(
			service.updateSpecification(actor, {
				id: saved.id,
				version: 3,
				name: actor,
				groupId: null,
			}),
		).rejects.toThrow("没有执行此产品操作的权限");
		await expect(
			service.updateSpecificationGroup(actor, {
				id: first.id,
				version: 3,
				name: actor,
			}),
		).rejects.toThrow("没有执行此产品操作的权限");
		await expect(
			service.deleteSpecificationGroup(actor, { id: first.id, version: 3 }),
		).rejects.toThrow("没有执行此产品操作的权限");
		await expect(
			service.createSpecification(actor, { name: actor, values: ["Small"] }),
		).rejects.toThrow("没有执行此产品操作的权限");
		await expect(
			service.createSpecificationGroup(actor, { name: actor }),
		).rejects.toThrow("没有执行此产品操作的权限");
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		await expect(service.specificationGroups(actor, {})).rejects.toThrow(
			"停用",
		);
		await expect(service.specificationOptions(actor, {})).rejects.toThrow(
			"停用",
		);
	} finally {
		await db.productCatalogEntry.deleteMany({
			where: { name: { startsWith: actor } },
		});
		await db.productSpecification.deleteMany({
			where: { name: { startsWith: actor } },
		});
		await db.productSpecificationGroup.deleteMany({
			where: { name: { startsWith: actor } },
		});
		await db.organization.deleteMany({ where: { id: other } });
		await db.accessAudit.deleteMany({ where: { actorId: actor } });
		await db.accessMember.deleteMany({ where: { userId: actor } });
		await db.accessRole.deleteMany({ where: { id: actor } });
		await db.user.deleteMany({ where: { id: actor } });
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: policy.enabled },
		});
	}
}, 30_000);
