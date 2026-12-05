import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	database.pathname !== "/crm_access_control_20261006"
)
	throw new Error("Dedicated logistics database required");
const client = new Client({ connectionString: database.toString() });
const id = `logistics-constraints-${randomUUID()}`;
const baseline = {
	product: {
		length: "10",
		width: "20",
		height: "30",
		volume: "0.123456",
		netWeight: null,
	},
	packaging: {
		length: null,
		width: null,
		height: null,
		volume: null,
		grossWeight: null,
		productCount: "1.23456789",
		description: "Box",
	},
	carton: {
		length: null,
		width: null,
		height: null,
		volume: null,
		netWeight: null,
		grossWeight: "999999999999.123456",
		productCount: "0.000001",
		packagingMethod: "",
	},
};
let checks = 0;
await client.connect();
try {
	await client.query("BEGIN");
	await client.query(
		'INSERT INTO "productCatalogEntry" (id,"organizationId",code,"normalizedCode",name,"updatedAt",logistics) VALUES ($1,$2,$1,$1,$1,now(),$3::jsonb)',
		[id, "workspace", JSON.stringify(baseline)],
	);
	const invalid = async (value) => {
		await client.query("SAVEPOINT logistics_case");
		let rejected = false;
		try {
			await client.query(
				'UPDATE "productCatalogEntry" SET logistics=$1::jsonb WHERE id=$2',
				[JSON.stringify(value), id],
			);
		} catch (error) {
			assert.equal(error.code, "23514");
			rejected = true;
		}
		await client.query("ROLLBACK TO SAVEPOINT logistics_case");
		assert.equal(rejected, true);
		checks++;
	};
	for (const value of [
		null,
		[],
		{},
		{ ...baseline, hidden: true },
		{ ...baseline, product: null },
	])
		await invalid(value);
	for (const volume of ["NaN", "-1", "1e3", "0.0000001", "01", 1, true])
		await invalid({ ...baseline, product: { ...baseline.product, volume } });
	for (const productCount of ["1.123456789", "-1", "", 12])
		await invalid({
			...baseline,
			packaging: { ...baseline.packaging, productCount },
		});
	await invalid({
		...baseline,
		carton: { ...baseline.carton, packagingMethod: null },
	});
	await invalid({
		...baseline,
		packaging: { ...baseline.packaging, description: "x".repeat(20001) },
	});
	const stored = await client.query(
		'SELECT logistics FROM "productCatalogEntry" WHERE id=$1',
		[id],
	);
	assert.deepEqual(stored.rows[0].logistics, baseline);
	checks++;
	await client.query(
		'UPDATE "productCatalogEntry" SET logistics=NULL WHERE id=$1',
		[id],
	);
	checks++;
} finally {
	await client.query("ROLLBACK");
	const remaining = await client.query(
		'SELECT count(*)::int AS count FROM "productCatalogEntry" WHERE id=$1',
		[id],
	);
	assert.equal(remaining.rows[0].count, 0);
	await client.end();
}
process.stdout.write(`${JSON.stringify({ checks, cleanup: true })}\n`);
