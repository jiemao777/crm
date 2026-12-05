import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";

const require = createRequire(import.meta.url);
const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");

test("matching settings migration isolates four sections and accepts clearing without changing other sections", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	assert.equal(address.hostname, "127.0.0.1");
	assert.equal(address.port, "55441");
	if (!isOwnedTestDatabase())
		assert.equal(address.pathname, "/crm_access_control_20261006");
	const client = new Client({ connectionString: address.toString() });
	const schema = `customer_matching_${randomUUID().replaceAll("-", "")}`;
	await client.connect();
	try {
		await client.query("BEGIN");
		await client.query(`CREATE SCHEMA "${schema}"`);
		await client.query(`SET LOCAL search_path TO "${schema}"`);
		await client.query(
			await readFile(
				new URL(
					"../prisma/migrations/20261012120000_customer_matching_settings/migration.sql",
					import.meta.url,
				),
				"utf8",
			),
		);
		for (const section of [
			"COUNTRY",
			"CUSTOMER_TYPE",
			"PRODUCT",
			"COMPANY_SIZE",
		]) {
			await client.query(
				'INSERT INTO "customerMatchingSettings" (section,"values","updatedById","updatedAt") VALUES ($1,$2,$3,CURRENT_TIMESTAMP)',
				[section, ["fixture"], "fixture-actor"],
			);
		}
		await client.query(
			'UPDATE "customerMatchingSettings" SET "values"=$1,version=version+1 WHERE section=$2',
			[[], "COUNTRY"],
		);
		assert.deepEqual(
			(
				await client.query(
					'SELECT "values",version FROM "customerMatchingSettings" WHERE section=$1',
					["COUNTRY"],
				)
			).rows[0],
			{ values: [], version: 2 },
		);
		assert.equal(
			(
				await client.query(
					'SELECT count(*)::int count FROM "customerMatchingSettings" WHERE section<>$1 AND version=1',
					["COUNTRY"],
				)
			).rows[0].count,
			3,
		);
		const clothing = Array.from(
			{ length: 559 },
			(_, index) => `fixture-product-${index}`,
		);
		await client.query(
			'UPDATE "customerMatchingSettings" SET "values"=$1 WHERE section=$2',
			[clothing, "PRODUCT"],
		);
		assert.deepEqual(
			(
				await client.query(
					'SELECT "values" FROM "customerMatchingSettings" WHERE section=$1',
					["PRODUCT"],
				)
			).rows[0].values,
			clothing,
		);
		for (const [column, invalid] of [
			["section", "UNKNOWN"],
			["version", 0],
			["updatedById", " actor"],
			["updatedById", "actor\t"],
			["values", [null]],
			["values", [""]],
			["values", Array(20001).fill("fixture")],
		]) {
			await client.query("SAVEPOINT invalid_matching");
			let failure;
			try {
				await client.query(
					`UPDATE "customerMatchingSettings" SET "${column}"=$1 WHERE section=$2`,
					[invalid, "COUNTRY"],
				);
			} catch (error) {
				failure = error;
			}
			await client.query("ROLLBACK TO SAVEPOINT invalid_matching");
			assert.equal(failure?.code, "23514");
		}
		await client.query("ROLLBACK");
		assert.equal(
			(
				await client.query(
					"SELECT count(*)::int count FROM pg_namespace WHERE nspname=$1",
					[schema],
				)
			).rows[0].count,
			0,
		);
	} finally {
		await client.query("ROLLBACK");
		await client.end();
	}
});
