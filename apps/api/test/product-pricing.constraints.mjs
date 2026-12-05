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
	throw new Error("Dedicated pricing constraints database required");
const client = new Client({ connectionString: database.toString() });
const id = `pricing-constraints-${randomUUID()}`;
let checks = 0;
await client.connect();
try {
	await client.query("BEGIN");
	await client.query(
		'INSERT INTO "productCatalogEntry" (id,"organizationId",code,"normalizedCode",name,"updatedAt") VALUES ($1,$2,$1,$1,$1,now())',
		[id, "workspace"],
	);
	await client.query(
		'INSERT INTO "productPricing" ("productId","organizationId",mode,currency,amount) VALUES ($1,$2,$3,$4,$5)',
		[id, "workspace", "fixed", "USD", "1"],
	);
	await client.query("SET CONSTRAINTS ALL IMMEDIATE");
	await client.query("SET CONSTRAINTS ALL DEFERRED");
	const invalid = async (operation) => {
		await client.query("SAVEPOINT pricing_case");
		let rejected = false;
		try {
			await operation();
			await client.query("SET CONSTRAINTS ALL IMMEDIATE");
		} catch (error) {
			assert.equal(error.code, "23514");
			rejected = true;
		}
		await client.query("ROLLBACK TO SAVEPOINT pricing_case");
		await client.query("SET CONSTRAINTS ALL DEFERRED");
		assert.equal(rejected, true);
		checks++;
	};
	const tier = async (position, quantity) =>
		client.query(
			'INSERT INTO "productPriceTier" (id,"productId","organizationId",position,"minimumQuantity",amount) VALUES ($1,$2,$3,$4,$5,$6)',
			[randomUUID(), id, "workspace", position, quantity, "1"],
		);
	for (const amount of ["-1", "NaN"])
		await invalid(() =>
			client.query(
				'UPDATE "productPricing" SET amount=$1 WHERE "productId"=$2',
				[amount, id],
			),
		);
	await invalid(() =>
		client.query(
			'UPDATE "productPricing" SET currency=$1 WHERE "productId"=$2',
			["usd", id],
		),
	);
	await invalid(() =>
		client.query(
			'UPDATE "productPricing" SET "minimumOrderQuantity"=0 WHERE "productId"=$1',
			[id],
		),
	);
	await invalid(() =>
		client.query(
			'UPDATE "productPricing" SET mode=$1,amount=NULL,minimum=3,maximum=2 WHERE "productId"=$2',
			["range", id],
		),
	);
	await invalid(() =>
		client.query(
			'UPDATE "productPricing" SET mode=$1,amount=NULL WHERE "productId"=$2',
			["tiered", id],
		),
	);
	await invalid(() => tier(0, "1"));
	await invalid(async () => {
		await client.query(
			'UPDATE "productPricing" SET mode=$1,amount=NULL WHERE "productId"=$2',
			["tiered", id],
		);
		await tier(1, "1");
	});
	await invalid(async () => {
		await client.query(
			'UPDATE "productPricing" SET mode=$1,amount=NULL WHERE "productId"=$2',
			["tiered", id],
		);
		await tier(0, "10");
		await tier(1, "1");
	});
	await client.query(
		'UPDATE "productPricing" SET mode=$1,amount=NULL WHERE "productId"=$2',
		["tiered", id],
	);
	await tier(0, "1");
	await tier(1, "10");
	await client.query("SET CONSTRAINTS ALL IMMEDIATE");
	assert.equal(
		(
			await client.query(
				'SELECT count(*)::int AS count FROM "productPriceTier" WHERE "productId"=$1',
				[id],
			)
		).rows[0].count,
		2,
	);
	checks++;
	for (const amount of ["-1", "NaN"])
		await invalid(() =>
			client.query(
				'UPDATE "productCatalogEntry" SET "costPrice"=$1,"costCurrency"=$2 WHERE id=$3',
				[amount, "USD", id],
			),
		);
	await invalid(() =>
		client.query(
			'UPDATE "productCatalogEntry" SET "costPrice"=1,"costCurrency"=NULL WHERE id=$1',
			[id],
		),
	);
	await invalid(() =>
		client.query(
			'UPDATE "productCatalogEntry" SET "costPrice"=NULL,"costCurrency"=$1 WHERE id=$2',
			["USD", id],
		),
	);
	await invalid(() =>
		client.query(
			'UPDATE "productCatalogEntry" SET "costPrice"=1,"costCurrency"=$1 WHERE id=$2',
			["usd", id],
		),
	);
	await client.query(
		'UPDATE "productCatalogEntry" SET "costPrice"=$1,"costCurrency"=$2 WHERE id=$3',
		["999999999999.123456", "USD", id],
	);
	assert.equal(
		(
			await client.query(
				'SELECT "costPrice"::text AS amount FROM "productCatalogEntry" WHERE id=$1',
				[id],
			)
		).rows[0].amount,
		"999999999999.123456",
	);
	checks++;
} finally {
	await client.query("ROLLBACK");
	assert.equal(
		(
			await client.query(
				'SELECT count(*)::int AS count FROM "productCatalogEntry" WHERE id=$1',
				[id],
			)
		).rows[0].count,
		0,
	);
	await client.end();
}
process.stdout.write(`${JSON.stringify({ checks, cleanup: true })}\n`);
