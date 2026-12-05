import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { db } from "../src/client";

test("order document template migration retains generation version lineage", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		!isOwnedTestDatabase() &&
		(address.hostname !== "127.0.0.1" ||
			address.port !== "55441" ||
			address.pathname !== "/crm_access_control_20261006")
	)
		throw new Error("Isolated template migration database required");
	const schema = `order_template_${randomUUID().replaceAll("-", "")}`;
	const migration = await readFile(
		new URL(
			"../prisma/migrations/20261012070000_sales_order_document_templates/migration.sql",
			import.meta.url,
		),
		"utf8",
	);
	const rollback = new Error("Template migration verification rollback");
	try {
		await db.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
			await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
			await tx.$executeRawUnsafe(
				'CREATE TABLE "customerDocument" ("id" TEXT PRIMARY KEY)',
			);
			for (const statement of migration
				.split(";")
				.filter((value) => value.trim()))
				await tx.$executeRawUnsafe(statement);
			await tx.$executeRaw`INSERT INTO "customerDocument" (id) VALUES ('document')`;
			await tx.$executeRaw`INSERT INTO "salesOrderDocumentTemplate" (id, name, "ownerId", "updatedAt") VALUES ('template', 'PI', 'owner', NOW())`;
			const bytes = Buffer.from("isolated-template-version");
			const hash = "a".repeat(64);
			await tx.$executeRaw`INSERT INTO "salesOrderDocumentTemplateVersion" (id, "templateId", version, filename, content, sha256, "byteSize", bindings, "createdById") VALUES ('version-one', 'template', 1, 'PI.xlsx', ${bytes}, ${hash}, ${bytes.length}, '{}'::jsonb, 'owner')`;
			const requestId = randomUUID();
			await tx.$executeRaw`INSERT INTO "salesOrderDocumentGeneration" (id, "requestId", "orderId", "companyId", "generatedById", "templateVersionId", snapshot, "snapshotSha256", format, "documentId") VALUES ('generation', ${requestId}, 'order', 'customer', 'owner', 'version-one', '{"schemaVersion":1}'::jsonb, ${hash}, 'XLSX', 'document')`;
			await tx.$executeRaw`INSERT INTO "salesOrderDocumentTemplateVersion" (id, "templateId", version, filename, content, sha256, "byteSize", bindings, "createdById") VALUES ('version-two', 'template', 2, 'PI.xlsx', ${bytes}, ${"b".repeat(64)}, ${bytes.length}, '{}'::jsonb, 'owner')`;
			await tx.$executeRaw`UPDATE "salesOrderDocumentTemplate" SET version = 2 WHERE id = 'template'`;
			expect(
				await tx.$queryRaw`SELECT "templateVersionId", "snapshotSha256", format FROM "salesOrderDocumentGeneration" WHERE id = 'generation'`,
			).toEqual([
				{
					templateVersionId: "version-one",
					snapshotSha256: hash,
					format: "XLSX",
				},
			]);
			for (const [statement, code] of [
				[
					"DELETE FROM \"salesOrderDocumentTemplateVersion\" WHERE id = 'version-one'",
					"23503",
				],
				[
					'UPDATE "salesOrderDocumentTemplateVersion" SET "byteSize" = 1 WHERE id = \'version-two\'',
					"23514",
				],
				[
					"UPDATE \"salesOrderDocumentTemplateVersion\" SET filename = 'PI.xlsm' WHERE id = 'version-two'",
					"23514",
				],
				[
					"UPDATE \"salesOrderDocumentTemplateVersion\" SET sha256 = 'invalid' WHERE id = 'version-two'",
					"23514",
				],
				[
					"UPDATE \"salesOrderDocumentTemplateVersion\" SET bindings = '[]'::jsonb WHERE id = 'version-two'",
					"23514",
				],
				[
					"UPDATE \"salesOrderDocumentTemplateVersion\" SET version = 1 WHERE id = 'version-two'",
					"23505",
				],
				[
					"UPDATE \"salesOrderDocumentGeneration\" SET format = 'JSON' WHERE id = 'generation'",
					"23514",
				],
				[
					"UPDATE \"salesOrderDocumentGeneration\" SET \"requestId\" = 'invalid' WHERE id = 'generation'",
					"23514",
				],
			] as const) {
				await tx.$executeRawUnsafe("SAVEPOINT invalid_template_case");
				let failure: unknown;
				try {
					await tx.$executeRawUnsafe(statement);
				} catch (error) {
					failure = error;
				}
				await tx.$executeRawUnsafe(
					"ROLLBACK TO SAVEPOINT invalid_template_case",
				);
				expect(failure).toBeInstanceOf(Error);
				expect(String(failure)).toContain(code);
			}
			await tx.$executeRaw`DELETE FROM "customerDocument" WHERE id = 'document'`;
			expect(
				await tx.$queryRaw`SELECT "documentId", "templateVersionId" FROM "salesOrderDocumentGeneration" WHERE id = 'generation'`,
			).toEqual([{ documentId: null, templateVersionId: "version-one" }]);
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	}
	const remaining = await db.$queryRaw<
		Array<{ count: bigint }>
	>`SELECT count(*) FROM pg_namespace WHERE nspname = ${schema}`;
	expect(remaining[0]?.count).toBe(0n);
}, 15000);
