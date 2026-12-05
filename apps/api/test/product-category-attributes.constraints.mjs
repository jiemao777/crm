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
	throw new Error("Dedicated category attributes database required");
const client = new Client({ connectionString: database.toString() });
const id = `category-constraints-${randomUUID()}`;
const baseline = [{ name: "Material", value: " Nomex\n " }];
let checks = 0;
await client.connect();
try {
	await client.query("BEGIN");
	await client.query(
		'INSERT INTO "productCatalogEntry" (id,"organizationId",code,"normalizedCode",name,"updatedAt","categoryAttributes") VALUES ($1,\'workspace\',$1,$1,$1,now(),$2::jsonb)',
		[id, JSON.stringify(baseline)],
	);
	for (const value of [
		null,
		{},
		[{ name: "Material", value: 1 }],
		[{ name: "Material", value: "x", hidden: true }],
		[
			{ name: "Material", value: "x" },
			{ name: "Material", value: "y" },
		],
		[
			{ name: "Material", value: "x" },
			{ name: "\u3000\tMaterial\ufeff", value: "y" },
		],
	]) {
		await client.query("SAVEPOINT category_case");
		let rejected = false;
		try {
			await client.query(
				'UPDATE "productCatalogEntry" SET "categoryAttributes"=$1::jsonb WHERE id=$2',
				[JSON.stringify(value), id],
			);
		} catch (error) {
			assert.equal(error.code, "23514");
			rejected = true;
		}
		await client.query("ROLLBACK TO SAVEPOINT category_case");
		assert.equal(rejected, true);
		checks++;
	}
	const stored = await client.query(
		'SELECT "categoryAttributes" FROM "productCatalogEntry" WHERE id=$1',
		[id],
	);
	assert.deepEqual(stored.rows[0].categoryAttributes, baseline);
	checks++;
	await client.query(
		'UPDATE "productCatalogEntry" SET "categoryAttributes"=\'[]\'::jsonb WHERE id=$1',
		[id],
	);
	checks++;
} finally {
	await client.query("ROLLBACK");
	const cleanup = await client.query(
		'SELECT COUNT(*)::int AS count FROM "productCatalogEntry" WHERE id=$1',
		[id],
	);
	assert.equal(cleanup.rows[0].count, 0);
	await client.end();
}
process.stdout.write(`${JSON.stringify({ checks, cleanup: true })}\n`);
