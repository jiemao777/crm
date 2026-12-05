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
	throw new Error("Dedicated attributes database required");
const client = new Client({ connectionString: database.toString() });
const id = `attributes-constraints-${randomUUID()}`;
const baseline = [
	{ name: "Material", value: " Nomex\n " },
	{ name: "Material", value: "" },
];
let checks = 0;
await client.connect();
try {
	await client.query("BEGIN");
	await client.query(
		'INSERT INTO "productCatalogEntry" (id,"organizationId",code,"normalizedCode",name,"updatedAt","customAttributes") VALUES ($1,$2,$1,$1,$1,now(),$3::jsonb)',
		[id, "workspace", JSON.stringify(baseline)],
	);
	const invalid = async (value) => {
		await client.query("SAVEPOINT attributes_case");
		let rejected = false;
		try {
			await client.query(
				'UPDATE "productCatalogEntry" SET "customAttributes"=$1::jsonb WHERE id=$2',
				[JSON.stringify(value), id],
			);
		} catch (error) {
			assert.equal(error.code, "23514");
			rejected = true;
		}
		await client.query("ROLLBACK TO SAVEPOINT attributes_case");
		assert.equal(rejected, true, "Invalid attributes accepted");
		checks++;
	};
	for (const value of [
		null,
		{},
		[null],
		[{}],
		[{ name: "x" }],
		[{ name: "", value: "" }],
		[{ name: " ", value: "x" }],
		[{ name: "\t\n", value: "x" }],
		[{ name: "\u00a0\u3000", value: "x" }],
		[{ name: "\ufeff\u2028\u2029\u202f\u205f", value: "x" }],
		[{ name: 1, value: "x" }],
		[{ name: "x", value: 1 }],
		[{ name: "x", value: "y", hidden: true }],
		[{ name: "x".repeat(501), value: "" }],
		[{ name: "😀".repeat(251), value: "" }],
		[{ name: "x", value: `${"😀".repeat(10000)}x` }],
		Array.from({ length: 1001 }, () => ({ name: "x", value: "" })),
	])
		await invalid(value);
	const stored = await client.query(
		'SELECT "customAttributes" FROM "productCatalogEntry" WHERE id=$1',
		[id],
	);
	assert.deepEqual(stored.rows[0].customAttributes, baseline);
	checks++;
	await client.query(
		'UPDATE "productCatalogEntry" SET "customAttributes"=$1::jsonb WHERE id=$2',
		[
			JSON.stringify([{ name: "😀".repeat(250), value: "😀".repeat(10000) }]),
			id,
		],
	);
	checks++;
	await client.query(
		'UPDATE "productCatalogEntry" SET "customAttributes"=\'[]\'::jsonb WHERE id=$1',
		[id],
	);
	checks++;
	await client.query("SAVEPOINT legacy_attributes");
	await client.query(
		'ALTER TABLE "productCatalogEntry" DROP CONSTRAINT "productCatalogEntry_customAttributes_fields"',
	);
	await client.query(
		'UPDATE "productCatalogEntry" SET "customAttributes"=$1::jsonb WHERE id=$2',
		[JSON.stringify([{ name: "\t\u3000", value: "Legacy invalid" }]), id],
	);
	let legacyRejected = false;
	try {
		await client.query(
			'ALTER TABLE "productCatalogEntry" ADD CONSTRAINT "productCatalogEntry_customAttributes_fields" CHECK ("validProductCustomAttributes"("customAttributes"))',
		);
	} catch (error) {
		assert.equal(error.code, "23514");
		legacyRejected = true;
	}
	await client.query("ROLLBACK TO SAVEPOINT legacy_attributes");
	assert.equal(legacyRejected, true);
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
