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
	throw new Error("Dedicated customs database required");
const client = new Client({ connectionString: database.toString() });
const id = `customs-constraints-${randomUUID()}`;
const baseline = {
	hsCode: "0101210000",
	chineseName: "测试",
	englishName: "Test",
	rebateRate: "13.000001",
	vatRate: "100.000000",
};
let checks = 0;
await client.connect();
try {
	await client.query("BEGIN");
	await client.query(
		'INSERT INTO "productCatalogEntry" (id,"organizationId",code,"normalizedCode",name,"updatedAt",customs) VALUES ($1,$2,$1,$1,$1,now(),$3::jsonb)',
		[id, "workspace", JSON.stringify(baseline)],
	);
	const invalid = async (value) => {
		await client.query("SAVEPOINT customs_case");
		let rejected = false;
		try {
			await client.query(
				'UPDATE "productCatalogEntry" SET customs=$1::jsonb WHERE id=$2',
				[JSON.stringify(value), id],
			);
		} catch (error) {
			assert.equal(error.code, "23514");
			rejected = true;
		}
		await client.query("ROLLBACK TO SAVEPOINT customs_case");
		assert.equal(rejected, true);
		checks++;
	};
	for (const value of [
		null,
		[],
		{},
		{ ...baseline, hidden: true },
		{ ...baseline, hsCode: null },
		{ ...baseline, englishName: 1 },
	])
		await invalid(value);
	for (const field of ["rebateRate", "vatRate"]) {
		for (const value of [
			"",
			"NaN",
			"-1",
			"1e2",
			"01",
			"100.000001",
			"0.0000001",
			13,
			true,
		])
			await invalid({ ...baseline, [field]: value });
	}
	for (const [field, limit] of [
		["hsCode", 100],
		["chineseName", 500],
		["englishName", 500],
	]) {
		await invalid({ ...baseline, [field]: "x".repeat(limit + 1) });
		await invalid({ ...baseline, [field]: `${"😀".repeat(limit / 2)}x` });
		await client.query("SAVEPOINT customs_boundary");
		await client.query(
			'UPDATE "productCatalogEntry" SET customs=$1::jsonb WHERE id=$2',
			[JSON.stringify({ ...baseline, [field]: "😀".repeat(limit / 2) }), id],
		);
		await client.query("ROLLBACK TO SAVEPOINT customs_boundary");
		checks++;
	}
	const stored = await client.query(
		'SELECT customs FROM "productCatalogEntry" WHERE id=$1',
		[id],
	);
	assert.deepEqual(stored.rows[0].customs, baseline);
	checks++;
	await client.query(
		'UPDATE "productCatalogEntry" SET customs=$1::jsonb WHERE id=$2',
		[
			JSON.stringify({
				hsCode: "",
				chineseName: "",
				englishName: "",
				rebateRate: null,
				vatRate: null,
			}),
			id,
		],
	);
	checks++;
	await client.query(
		'UPDATE "productCatalogEntry" SET customs=NULL WHERE id=$1',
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
