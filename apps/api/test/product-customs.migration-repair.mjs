import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
const database = new URL(process.env.DATABASE_URL ?? "");
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.port, "55441");
assert.equal(database.pathname, "/crm_access_control_20261006");
const client = new Client({ connectionString: database.toString() });
await client.connect();
try {
	const migration = await client.query(
		'SELECT finished_at,rolled_back_at FROM "_prisma_migrations" WHERE migration_name=$1 ORDER BY started_at DESC LIMIT 1',
		["20261012009000_product_customs"],
	);
	assert.equal(migration.rows.length, 1);
	assert.equal(migration.rows[0].finished_at, null);
	assert.equal(migration.rows[0].rolled_back_at, null);
	const state = await client.query(
		'SELECT count(*)::int AS count FROM "productCatalogEntry" WHERE customs IS NOT NULL',
	);
	assert.equal(state.rows[0].count, 0);
	const fn = await client.query(
		"SELECT to_regprocedure('\"validProductCustoms\"(jsonb)') AS function",
	);
	assert.equal(fn.rows[0].function, null);
	await client.query('ALTER TABLE "productCatalogEntry" DROP COLUMN customs');
} finally {
	await client.end();
}
const resolved = spawnSync(
	process.execPath,
	[
		"node_modules/prisma/build/index.js",
		"migrate",
		"resolve",
		"--rolled-back",
		"20261012009000_product_customs",
	],
	{
		cwd: "F:/AIcrm/packages/db",
		env: process.env,
		stdio: "inherit",
		windowsHide: true,
	},
);
if (resolved.error) throw resolved.error;
assert.equal(resolved.status, 0);
