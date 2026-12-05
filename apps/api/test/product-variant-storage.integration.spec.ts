import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		database.port !== "55441" ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated variant database required");

test("variant selections reject foreign organizations and protect referenced specifications and values", async () => {
	const organizationId = `variant-storage-${randomUUID()}`;
	const other = `${organizationId}-other`;
	try {
		for (const id of [organizationId, other])
			await db.organization.create({
				data: { id, name: id, slug: id, createdAt: new Date() },
			});
		const product = await db.productCatalogEntry.create({
			data: {
				organizationId,
				name: "Product",
				code: "V001",
				normalizedCode: "v001",
			},
		});
		const specification = await db.productSpecification.create({
			data: {
				organizationId,
				name: "Color",
				normalizedName: "color",
				values: {
					create: [{ name: "Red", normalizedName: "red", position: 0 }],
				},
			},
			include: { values: true },
		});
		const foreign = await db.productSpecification.create({
			data: {
				organizationId: other,
				name: "Size",
				normalizedName: "size",
				values: {
					create: [{ name: "Small", normalizedName: "small", position: 0 }],
				},
			},
			include: { values: true },
		});
		const valueId = specification.values[0]?.id;
		const foreignValueId = foreign.values[0]?.id;
		if (!valueId || !foreignValueId) throw new Error("Fixture values missing");
		const variant = await db.productVariant.create({
			data: {
				organizationId,
				productId: product.id,
				combinationKey: "red",
				position: 0,
			},
		});
		expect(variant.version).toBe(1);
		expect(variant.enabled).toBe(true);
		await expect(
			Promise.resolve(
				db.productVariant.create({
					data: {
						organizationId: other,
						productId: product.id,
						combinationKey: "foreign",
						position: 1,
					},
				}),
			),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productVariant.create({
					data: {
						organizationId,
						productId: product.id,
						combinationKey: "red",
						position: 1,
					},
				}),
			),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productVariant.create({
					data: {
						organizationId,
						productId: product.id,
						combinationKey: "over-limit",
						position: 1000,
					},
				}),
			),
		).rejects.toThrow();
		const selection = {
			organizationId,
			variantId: variant.id,
			specificationId: specification.id,
			valueId,
			position: 0,
		};
		await expect(
			Promise.resolve(
				db.productVariantSelection.create({
					data: {
						...selection,
						specificationId: foreign.id,
						valueId: foreignValueId,
					},
				}),
			),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productVariantSelection.create({
					data: { ...selection, valueId: foreignValueId },
				}),
			),
		).rejects.toThrow();
		await db.productVariantSelection.create({ data: selection });
		await expect(
			Promise.resolve(
				db.productSpecificationValue.delete({ where: { id: valueId } }),
			),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productSpecification.delete({ where: { id: specification.id } }),
			),
		).rejects.toThrow();
		expect(
			await db.productSpecificationValue.count({ where: { id: valueId } }),
		).toBe(1);
		await db.productCatalogEntry.delete({ where: { id: product.id } });
		expect(await db.productVariant.count({ where: { id: variant.id } })).toBe(
			0,
		);
		expect(
			await db.productVariantSelection.count({
				where: { variantId: variant.id },
			}),
		).toBe(0);
		await db.productSpecification.delete({ where: { id: specification.id } });
		expect(
			await db.productSpecificationValue.count({ where: { id: valueId } }),
		).toBe(0);
	} finally {
		await db.productCatalogEntry.deleteMany({
			where: { organizationId: { in: [organizationId, other] } },
		});
		await db.productSpecification.deleteMany({
			where: { organizationId: { in: [organizationId, other] } },
		});
		await db.organization.deleteMany({
			where: { id: { in: [organizationId, other] } },
		});
	}
	expect(
		await db.organization.count({
			where: { id: { in: [organizationId, other] } },
		}),
	).toBe(0);
});
