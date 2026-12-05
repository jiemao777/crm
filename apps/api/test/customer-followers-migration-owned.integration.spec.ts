import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

test("follower migration imports private ownership without changing customer values", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned empty migration database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
	const client = new Client({ connectionString: address.toString() });
	await client.connect();
	try {
		expect(
			(await client.query("SELECT count(*)::int count FROM company")).rows[0]
				.count,
		).toBe(0);
		await client.query('DROP TABLE IF EXISTS "customerFollower"');
		await client.query(
			'ALTER TABLE company DROP COLUMN IF EXISTS "followingVersion"',
		);
		await client.query(
			'INSERT INTO "user"(id,name,email,"updatedAt") VALUES ($1,$1,$2,now()),($3,$3,$4,now())',
			["actor", "actor@example.test", "second", "second@example.test"],
		);
		await client.query(
			"INSERT INTO company(id,name,\"ownerId\",\"customerType\",\"poolState\",\"updatedAt\") VALUES ($1,$1,$2,'CUSTOMER','PRIVATE',now()),($3,$3,$2,'LEAD','PRIVATE',now()),($4,$4,NULL,'CUSTOMER','PRIVATE',now()),($5,$5,NULL,'CUSTOMER','PRIVATE',now())",
			["private", "actor", "lead", "public", "unassigned"],
		);
		await client.query(
			'UPDATE company SET "poolState"=\'PUBLIC\',"poolEnteredAt"=now() WHERE id=$1',
			["public"],
		);
		const before = (
			await client.query(
				"SELECT to_jsonb(c) AS data FROM company c ORDER BY id",
			)
		).rows;
		const sql = readFileSync(
			new URL(
				"../../../packages/db/prisma/migrations/20261011143000_customer_following_members/migration.sql",
				import.meta.url,
			),
			"utf8",
		);
		await client.query(sql);
		expect(
			(
				await client.query(
					"SELECT to_jsonb(c) - 'followingVersion' AS data FROM company c ORDER BY id",
				)
			).rows,
		).toEqual(before);
		expect(
			(
				await client.query(
					'SELECT "companyId","userId" FROM "customerFollower" ORDER BY "companyId"',
				)
			).rows,
		).toEqual([
			{ companyId: "lead", userId: "actor" },
			{ companyId: "private", userId: "actor" },
		]);
		expect(
			(
				await client.query(
					'SELECT count(*)::int count FROM company WHERE "followingVersion"=0',
				)
			).rows[0].count,
		).toBe(4);
		await expect(
			client.query(
				'INSERT INTO "customerFollower"("companyId","userId") VALUES ($1,$2)',
				["private", "actor"],
			),
		).rejects.toMatchObject({ code: "23505" });
		await expect(
			client.query(
				'INSERT INTO "customerFollower"("companyId","userId") VALUES ($1,$2)',
				["private", "missing"],
			),
		).rejects.toMatchObject({ code: "23503" });
		await client.query(
			'INSERT INTO "customerFollower"("companyId","userId") VALUES ($1,$2)',
			["private", "second"],
		);
		expect(
			(
				await client.query(
					'SELECT count(*)::int count FROM "customerFollower" WHERE "companyId"=$1',
					["private"],
				)
			).rows[0].count,
		).toBe(2);
		await client.query('DELETE FROM "user" WHERE id=$1', ["second"]);
		expect(
			(
				await client.query(
					'SELECT count(*)::int count FROM "customerFollower" WHERE "companyId"=$1',
					["private"],
				)
			).rows[0].count,
		).toBe(1);
		await client.query("DELETE FROM company WHERE id=$1", ["private"]);
		expect(
			(
				await client.query(
					'SELECT count(*)::int count FROM "customerFollower" WHERE "companyId"=$1',
					["private"],
				)
			).rows[0].count,
		).toBe(0);
	} finally {
		await client.end();
	}
});
