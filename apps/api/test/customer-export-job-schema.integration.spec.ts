import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { db } from "@crm/db";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const database = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

test("export migration enforces leases, terminal artifacts, idempotency and ordered unique customers", async () => {
	const schema = `export_test_${randomUUID().replaceAll("-", "")}`;
	const actor = randomUUID();
	const rollback = new Error("rollback export schema fixture");
	const migration = await readFile(
		"../../packages/db/prisma/migrations/20261010040000_customer_export_jobs/migration.sql",
		"utf8",
	);
	try {
		await db.$transaction(
			async (tx) => {
				await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				for (const statement of migration
					.split(";")
					.filter((sql) => sql.trim()))
					await tx.$executeRawUnsafe(statement);
				await tx.user.create({
					data: {
						id: actor,
						name: "Export fixture",
						email: `${actor}@example.invalid`,
					},
				});
				await tx.$executeRaw`
				INSERT INTO "customerExportJob" ("id", "createdById", "requestId", "inputHash", "name", "configuration", "total", "updatedAt")
				VALUES ('job', ${actor}, 'request', ${"a".repeat(64)}, 'Export', '{}'::jsonb, 2, now())
			`;
				const reject = async (statement: string) => {
					await tx.$executeRawUnsafe("SAVEPOINT invalid_export");
					let denied = false;
					try {
						await tx.$executeRawUnsafe(statement);
					} catch {
						denied = true;
					}
					await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT invalid_export");
					expect(denied).toBe(true);
				};
				await reject(`UPDATE "customerExportJob" SET "status" = 'RUNNING'`);
				await reject(`UPDATE "customerExportJob" SET "status" = 'COMPLETED'`);
				await reject(`UPDATE "customerExportJob" SET "status" = 'FAILED'`);
				await reject(`UPDATE "customerExportJob" SET "total" = 0`);
				await reject(
					`UPDATE "customerExportJob" SET "configuration" = '[]'::jsonb`,
				);
				await reject(`UPDATE "customerExportJob" SET "attempts" = -1`);
				await tx.$executeRawUnsafe(
					`INSERT INTO "customerExportJobItem" VALUES ('first', 'job', 0, 'customer-one'), ('second', 'job', 1, 'customer-two')`,
				);
				await reject(
					`INSERT INTO "customerExportJobItem" VALUES ('duplicate-order', 'job', 0, 'customer-three')`,
				);
				await reject(
					`INSERT INTO "customerExportJobItem" VALUES ('duplicate-customer', 'job', 2, 'customer-one')`,
				);
				await reject(
					`INSERT INTO "customerExportJobItem" VALUES ('negative', 'job', -1, 'customer-three')`,
				);
				await reject(
					`INSERT INTO "customerExportJob" SELECT 'duplicate', "createdById", "requestId", "inputHash", "name", "configuration", "status", "total", "attempts", "leaseToken", "leaseExpiresAt", "resultStorageKey", "resultSha256", "resultByteSize", "failureCode", "completedAt", "createdAt", "updatedAt" FROM "customerExportJob" WHERE "id" = 'job'`,
				);
				await tx.$executeRawUnsafe(
					`UPDATE "customerExportJob" SET "status" = 'RUNNING', "leaseToken" = 'worker', "leaseExpiresAt" = now() + interval '1 minute', "attempts" = 1`,
				);
				await reject(`UPDATE "customerExportJob" SET "status" = 'CANCELED'`);
				await tx.$executeRaw`
				UPDATE "customerExportJob" SET "status" = 'COMPLETED', "leaseToken" = NULL, "leaseExpiresAt" = NULL,
				"resultStorageKey" = ${randomUUID()}, "resultSha256" = ${"b".repeat(64)}, "resultByteSize" = 12, "completedAt" = now()
			`;
				await reject(`UPDATE "customerExportJob" SET "resultByteSize" = 0`);
				await reject(
					`UPDATE "customerExportJob" SET "resultStorageKey" = '../file'`,
				);
				const completed = await tx.$queryRaw<
					{ status: string; total: number }[]
				>`SELECT "status", "total" FROM "customerExportJob"`;
				expect(completed).toEqual([{ status: "COMPLETED", total: 2 }]);
				await tx.$executeRawUnsafe(
					`DELETE FROM "customerExportJob" WHERE "id" = 'job'`,
				);
				const items = await tx.$queryRaw<
					{ count: bigint }[]
				>`SELECT count(*) FROM "customerExportJobItem"`;
				expect(items[0]?.count).toBe(0n);
				throw rollback;
			},
			{ timeout: 20000 },
		);
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(await db.user.count({ where: { id: actor } })).toBe(0);
	const schemas = await db.$queryRaw<
		{ count: bigint }[]
	>`SELECT count(*) FROM information_schema.schemata WHERE schema_name = ${schema}`;
	expect(schemas[0]?.count).toBe(0n);
}, 25000);
