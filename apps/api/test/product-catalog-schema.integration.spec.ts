import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		database.port !== "55441" ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated product database required");

test("product migration isolates codes by organization and rejects corrupt identity or version", async () => {
	const schema = `product_test_${randomUUID().replaceAll("-", "")}`;
	const organization = randomUUID();
	const other = randomUUID();
	const rollback = new Error("Rollback product fixture");
	const migration = await readFile(
		"../../packages/db/prisma/migrations/20261010200000_product_catalog_basic_information/migration.sql",
		"utf8",
	);
	await expect(
		db.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			for (const statement of migration.split(";").filter((sql) => sql.trim()))
				await tx.$executeRawUnsafe(statement);
			for (const id of [organization, other])
				await tx.organization.create({
					data: {
						id,
						name: "Product fixture",
						slug: id,
						createdAt: new Date(),
					},
				});
			await tx.$executeRaw`INSERT INTO "productCatalogEntry" ("id", "organizationId", "code", "normalizedCode", "name", "model", "updatedAt") VALUES ('first', ${organization}, 'SKU-1', 'sku-1', 'Tube', 'Black tube', now()), ('other', ${other}, 'SKU-1', 'sku-1', 'Tube', '', now())`;
			const reject = async (statement: string) => {
				await tx.$executeRawUnsafe("SAVEPOINT invalid_product");
				let rejected = false;
				try {
					await tx.$executeRawUnsafe(statement);
				} catch {
					rejected = true;
				}
				await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT invalid_product");
				expect(rejected).toBe(true);
			};
			await reject(`UPDATE "productCatalogEntry" SET "version" = 0`);
			await reject(`UPDATE "productCatalogEntry" SET "name" = ' '`);
			await reject(`UPDATE "productCatalogEntry" SET "code" = ''`);
			await reject(
				`UPDATE "productCatalogEntry" SET "normalizedCode" = 'WRONG'`,
			);
			await reject(
				`UPDATE "productCatalogEntry" SET "model" = repeat('a', 501)`,
			);
			await reject(
				`INSERT INTO "productCatalogEntry" ("id", "organizationId", "code", "normalizedCode", "name", "updatedAt") SELECT 'duplicate', "organizationId", 'sku-1', 'sku-1', 'Duplicate', now() FROM "productCatalogEntry" WHERE "id" = 'first'`,
			);
			await reject(`DELETE FROM "organization" WHERE "id" = '${organization}'`);
			const rows = await tx.$queryRaw<
				Array<{ model: string; version: number }>
			>`SELECT "model", "version" FROM "productCatalogEntry" WHERE "id" = 'first'`;
			expect(rows).toEqual([{ model: "Black tube", version: 1 }]);
			throw rollback;
		}),
	).rejects.toThrow("Rollback product fixture");
	expect(
		await db.organization.count({
			where: { id: { in: [organization, other] } },
		}),
	).toBe(0);
	const schemas = await db.$queryRaw<
		Array<{ count: bigint }>
	>`SELECT count(*) FROM pg_namespace WHERE nspname = ${schema}`;
	expect(schemas[0]?.count).toBe(0n);
});
