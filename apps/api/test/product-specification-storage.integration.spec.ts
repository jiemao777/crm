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
	throw new Error("Dedicated product specification database required");

test("specifications enforce organization-wide names and same-organization groups with ordered values", async () => {
	const organizationId = `spec-storage-${randomUUID()}`;
	const otherId = `${organizationId}-other`;
	try {
		for (const id of [organizationId, otherId])
			await db.organization.create({
				data: { id, name: id, slug: id, createdAt: new Date() },
			});
		const first = await db.productSpecificationGroup.create({
			data: { organizationId, name: "Computer", normalizedName: "computer" },
		});
		const second = await db.productSpecificationGroup.create({
			data: { organizationId, name: "Phone", normalizedName: "phone" },
		});
		const other = await db.productSpecificationGroup.create({
			data: {
				organizationId: otherId,
				name: "Computer",
				normalizedName: "computer",
			},
		});
		const specification = await db.productSpecification.create({
			data: {
				organizationId,
				groupId: first.id,
				name: "Color",
				normalizedName: "color",
				values: {
					create: [
						{ name: "Blue", normalizedName: "blue", position: 1 },
						{ name: "Red", normalizedName: "red", position: 0 },
					],
				},
			},
			include: { values: { orderBy: { position: "asc" } } },
		});
		expect(specification.values.map((value) => value.name)).toEqual([
			"Red",
			"Blue",
		]);
		expect(specification.version).toBe(1);
		await expect(
			Promise.resolve(
				db.productSpecification.create({
					data: {
						organizationId,
						groupId: second.id,
						name: "COLOR",
						normalizedName: "color",
					},
				}),
			),
		).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productSpecification.create({
					data: {
						organizationId,
						groupId: other.id,
						name: "Size",
						normalizedName: "size",
					},
				}),
			),
		).rejects.toThrow();
		const crossOrganization = await db.productSpecification.create({
			data: {
				organizationId: otherId,
				groupId: other.id,
				name: "Color",
				normalizedName: "color",
			},
		});
		expect(crossOrganization.name).toBe("Color");
		for (const data of [
			{ name: "", normalizedName: "" },
			{ name: "Other", normalizedName: "wrong" },
			{ name: "Other", normalizedName: "other", version: 0 },
		])
			await expect(
				Promise.resolve(
					db.productSpecification.create({ data: { organizationId, ...data } }),
				),
			).rejects.toThrow();
		for (const data of [
			{ name: "RED", normalizedName: "red", position: 2 },
			{ name: "Green", normalizedName: "green", position: 1 },
			{ name: "Green", normalizedName: "green", position: -1 },
			{ name: "Green", normalizedName: "green", position: 200 },
		])
			await expect(
				Promise.resolve(
					db.productSpecificationValue.create({
						data: { specificationId: specification.id, ...data },
					}),
				),
			).rejects.toThrow();
		await expect(
			Promise.resolve(
				db.productSpecificationGroup.delete({ where: { id: first.id } }),
			),
		).rejects.toThrow();
		await db.productSpecification.delete({ where: { id: specification.id } });
		expect(
			await db.productSpecificationValue.count({
				where: { specificationId: specification.id },
			}),
		).toBe(0);
	} finally {
		await db.productSpecification.deleteMany({
			where: { organizationId: { in: [organizationId, otherId] } },
		});
		await db.productSpecificationGroup.deleteMany({
			where: { organizationId: { in: [organizationId, otherId] } },
		});
		await db.organization.deleteMany({
			where: { id: { in: [organizationId, otherId] } },
		});
	}
	expect(
		await db.organization.count({
			where: { id: { in: [organizationId, otherId] } },
		}),
	).toBe(0);
});
