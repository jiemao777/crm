import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";

const require = createRequire(import.meta.url);
const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");

test("customer recycle migration retains customers and enforces lifecycle constraints", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	assert.equal(address.hostname, "127.0.0.1");
	assert.equal(address.port, "55441");
	if (!isOwnedTestDatabase())
		assert.equal(address.pathname, "/crm_access_control_20261006");
	const client = new Client({ connectionString: address.toString() });
	const schema = `customer_recycle_${randomUUID().replaceAll("-", "")}`;
	const migration = await readFile(
		new URL(
			"../prisma/migrations/20261012100000_customer_recycle_entries/migration.sql",
			import.meta.url,
		),
		"utf8",
	);
	await client.connect();
	try {
		await client.query("BEGIN");
		await client.query(`CREATE SCHEMA "${schema}"`);
		await client.query(`SET LOCAL search_path TO "${schema}"`);
		await client.query(
			'CREATE TABLE "company" (id TEXT PRIMARY KEY, name TEXT NOT NULL)',
		);
		await client.query('INSERT INTO "company" VALUES ($1,$2)', [
			"customer",
			"Preserved customer",
		]);
		await client.query(migration);
		assert.deepEqual((await client.query('SELECT * FROM "company"')).rows, [
			{ id: "customer", name: "Preserved customer" },
		]);
		assert.equal(
			(await client.query('SELECT * FROM "customerRecycleEntry"')).rows.length,
			0,
		);
		await client.query(
			'INSERT INTO "customerRecycleEntry" ("companyId","deletedById") VALUES ($1,$2)',
			["customer", "actor"],
		);
		const entry = (await client.query('SELECT * FROM "customerRecycleEntry"'))
			.rows[0];
		assert.equal(entry.version, 1);
		assert.ok(entry.deletedAt instanceof Date);
		const rejected = async (sql, values, code) => {
			await client.query("SAVEPOINT invalid_entry");
			let error;
			try {
				await client.query(sql, values);
			} catch (failure) {
				error = failure;
			}
			await client.query("ROLLBACK TO SAVEPOINT invalid_entry");
			assert.equal(error?.code, code);
		};
		for (const actor of ["", " actor", "actor\t", "x".repeat(101)])
			await rejected(
				'UPDATE "customerRecycleEntry" SET "deletedById"=$1',
				[actor],
				"23514",
			);
		for (const version of [0, -1])
			await rejected(
				'UPDATE "customerRecycleEntry" SET version=$1',
				[version],
				"23514",
			);
		await rejected(
			'INSERT INTO "customerRecycleEntry" ("companyId","deletedById") VALUES ($1,$2)',
			["customer", "actor"],
			"23505",
		);
		await rejected(
			'INSERT INTO "customerRecycleEntry" ("companyId","deletedById") VALUES ($1,$2)',
			["missing", "actor"],
			"23503",
		);
		await client.query(
			'DELETE FROM "customerRecycleEntry" WHERE "companyId"=$1',
			["customer"],
		);
		assert.equal(
			(await client.query('SELECT * FROM "company"')).rows.length,
			1,
		);
		await client.query(
			'INSERT INTO "customerRecycleEntry" ("companyId","deletedById",version) VALUES ($1,$2,$3)',
			["customer", "actor", 2],
		);
		await client.query('DELETE FROM "company" WHERE id=$1', ["customer"]);
		assert.equal(
			(await client.query('SELECT * FROM "customerRecycleEntry"')).rows.length,
			0,
		);
		await client.query("ROLLBACK");
		assert.equal(
			(
				await client.query(
					"SELECT count(*)::int AS count FROM pg_namespace WHERE nspname=$1",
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
