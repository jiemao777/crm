import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { db } from "../src/client";
import { Prisma } from "../src/generated/prisma/client";

test("document source migration preserves existing rows and rejects inconsistent provenance", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		!isOwnedTestDatabase() &&
		(address.hostname !== "127.0.0.1" ||
			address.port !== "55441" ||
			address.pathname !== "/crm_access_control_20261006")
	)
		throw new Error("Isolated source migration database required");
	const schema = `document_source_${randomUUID().replaceAll("-", "")}`;
	const migration = await readFile(
		new URL(
			"../prisma/migrations/20261012050000_customer_document_sources/migration.sql",
			import.meta.url,
		),
		"utf8",
	);
	const rollback = new Error("Source migration verification rollback");
	try {
		await db.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
			await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
			await tx.$executeRawUnsafe(
				'CREATE TABLE "customerDocument" ("id" TEXT PRIMARY KEY, "companyId" TEXT, "status" TEXT, "createdAt" TIMESTAMP, "storageKey" TEXT, "sha256" TEXT, "byteSize" BIGINT)',
			);
			await tx.$executeRaw`INSERT INTO "customerDocument" ("id", "companyId", "status", "createdAt", "storageKey", "sha256", "byteSize") VALUES ('existing', 'company', 'READY', NOW(), 'preserved-key', 'preserved-hash', 7)`;
			for (const statement of migration
				.split(";")
				.filter((value) => value.trim()))
				await tx.$executeRawUnsafe(statement);
			const archiveMigration = await readFile(
				new URL(
					"../prisma/migrations/20261012060000_customer_document_archive_requests/migration.sql",
					import.meta.url,
				),
				"utf8",
			);
			for (const statement of archiveMigration
				.split(";")
				.filter((value) => value.trim()))
				await tx.$executeRawUnsafe(statement);
			const rows = await tx.$queryRaw<
				Array<{
					source: string;
					sourceAttachmentId: string | null;
					sourceOrderId: string | null;
					storageKey: string;
					sha256: string;
					byteSize: bigint;
				}>
			>`SELECT "source", "sourceAttachmentId", "sourceOrderId", "storageKey", "sha256", "byteSize" FROM "customerDocument" WHERE "id" = 'existing'`;
			expect(rows).toEqual([
				{
					source: "MANUAL",
					sourceAttachmentId: null,
					sourceOrderId: null,
					storageKey: "preserved-key",
					sha256: "preserved-hash",
					byteSize: 7n,
				},
			]);
			for (const [source, attachment, order, allowed] of [
				["MANUAL", null, null, true],
				["MAIL", "attachment", null, true],
				["MAIL", "x".repeat(100), null, true],
				["SALES_ORDER", null, "order", true],
				["MANUAL", "attachment", null, false],
				["MANUAL", null, "order", false],
				["MAIL", null, null, false],
				["MAIL", "attachment", "order", false],
				["MAIL", "", null, false],
				["MAIL", " attachment ", null, false],
				["MAIL", "\tattachment\n", null, false],
				["MAIL", "x".repeat(101), null, false],
				["SALES_ORDER", null, null, false],
				["SALES_ORDER", "attachment", "order", false],
				["SALES_ORDER", null, "", false],
				["SALES_ORDER", null, " order ", false],
				["SALES_ORDER", null, "\torder\n", false],
				["SALES_ORDER", null, "x".repeat(101), false],
			] as const) {
				await tx.$executeRawUnsafe("SAVEPOINT provenance_case");
				let accepted = true;
				let failureMessage = "";
				try {
					await tx.$executeRaw(
						Prisma.sql`UPDATE "customerDocument" SET "source" = ${source}::"CustomerDocumentSource", "sourceAttachmentId" = ${attachment}, "sourceOrderId" = ${order} WHERE "id" = 'existing'`,
					);
				} catch (error) {
					accepted = false;
					if (error instanceof Error) failureMessage = error.message;
				}
				await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT provenance_case");
				expect(accepted).toBe(allowed);
				if (!allowed) {
					expect(failureMessage).toContain("23514");
					expect(failureMessage).toContain(
						"customerDocument_source_provenance_check",
					);
				}
			}
			const requestId = randomUUID();
			for (const [source, request, allowed] of [
				["MANUAL", requestId, false],
				["MAIL", "invalid", false],
				["MAIL", requestId, true],
			] as const) {
				await tx.$executeRawUnsafe("SAVEPOINT request_case");
				let accepted = true;
				let failureMessage = "";
				try {
					await tx.$executeRaw(
						Prisma.sql`UPDATE "customerDocument" SET "source" = ${source}::"CustomerDocumentSource", "sourceAttachmentId" = ${source === "MAIL" ? "attachment" : null}, "archiveRequestId" = ${request} WHERE "id" = 'existing'`,
					);
				} catch (error) {
					accepted = false;
					if (error instanceof Error) failureMessage = error.message;
				}
				await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT request_case");
				expect(accepted).toBe(allowed);
				if (!allowed)
					expect(failureMessage).toContain(
						"customerDocument_archive_request_check",
					);
			}
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	}
	const remaining = await db.$queryRaw<Array<{ count: bigint }>>`
		SELECT count(*) FROM pg_namespace WHERE nspname = ${schema}
	`;
	expect(remaining[0]?.count).toBe(0n);
}, 15000);
