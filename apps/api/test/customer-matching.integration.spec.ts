import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { type Db, db, type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { CustomerMatchingService } from "../src/companies/customer-matching.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

test("matching settings enforce fresh permissions, independent versions and atomic audited concurrent saves", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const schema = `matching_service_${randomUUID().replaceAll("-", "")}`;
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
	});
	const connections: number[] = [];
	try {
		await client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			for (const table of [
				"user",
				"member",
				"accessPolicy",
				"accessMember",
				"accessRole",
				"accessAudit",
			])
				await tx.$executeRawUnsafe(
					`CREATE TABLE "${schema}"."${table}" (LIKE public."${table}" INCLUDING ALL)`,
				);
			const sql = await readFile(
				new URL(
					"../../../packages/db/prisma/migrations/20261012120000_customer_matching_settings/migration.sql",
					import.meta.url,
				),
				"utf8",
			);
			await tx.$executeRawUnsafe(sql);
			await tx.user.createMany({
				data: [
					{
						id: "writer",
						name: "Fixture writer",
						email: "writer@example.invalid",
					},
					{
						id: "reader",
						name: "Fixture reader",
						email: "reader@example.invalid",
					},
				],
			});
			await tx.member.createMany({
				data: ["writer", "reader"].map((id) => ({
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				})),
			});
			await tx.accessPolicy.create({
				data: { id: WORKSPACE_ID, enabled: true },
			});
			await tx.accessRole.createMany({
				data: [
					{
						id: "writer-role",
						name: "Fixture writer",
						grants: [
							{ resource: "settings", action: "read", scope: "all" },
							{ resource: "settings", action: "manage", scope: "all" },
						],
					},
					{
						id: "reader-role",
						name: "Fixture reader",
						grants: [{ resource: "settings", action: "read", scope: "all" }],
					},
				],
			});
			await tx.accessMember.createMany({
				data: ["writer", "reader"].map((id) => ({
					userId: id,
					roleIds: [`${id}-role`],
				})),
			});
		});
		const database = {
			$transaction: (
				operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
				options: object,
			) =>
				client.$transaction(async (tx) => {
					await tx.$executeRawUnsafe(
						`SET LOCAL search_path TO "${schema}", public`,
					);
					const rows = await tx.$queryRaw<
						Array<{ id: number }>
					>`SELECT pg_backend_pid() AS id`;
					if (rows[0]) connections.push(rows[0].id);
					return operation(tx);
				}, options),
		} as unknown as Db;
		const service = new CustomerMatchingService(database);
		const catalog = await service.catalog("reader");
		expect(
			catalog.COUNTRY.find((option) => option.value === "CN")?.keywords,
		).toEqual(expect.arrayContaining(["zhongguo", "CN"]));
		expect(
			catalog.CUSTOMER_TYPE.find((option) => option.label === "分销商")
				?.keywords,
		).toEqual(["分销商"]);
		expect(catalog.CUSTOMER_TYPE).toHaveLength(18);
		expect(catalog.COMPANY_SIZE.map((option) => option.label)).toEqual([
			"少于59人",
			"60-149人",
			"150-499人",
			"500-999人",
			"1000-4999人",
			"5000人以上",
		]);
		expect(
			catalog.COUNTRY.find((option) => option.value === "CN")?.parentId,
		).toBe(catalog.COUNTRY.find((option) => option.label === "东亚")?.value);
		expect(
			catalog.COUNTRY.find((option) => option.value === "US")?.parentId,
		).toBe(
			catalog.COUNTRY.find((option) => option.label === "北美地区")?.value,
		);
		expect(
			catalog.COUNTRY.find((option) => option.value === "BR")?.parentId,
		).toBe(catalog.COUNTRY.find((option) => option.label === "南美洲")?.value);
		expect(
			catalog.COUNTRY.find((option) => option.value === "AQ")?.parentId,
		).toBe("ANTARCTICA");
		expect(catalog.COUNTRY).toHaveLength(278);
		expect(catalog.COUNTRY.filter((option) => option.selectable)).toHaveLength(
			250,
		);
		expect(catalog.COUNTRY.find((option) => option.value === "XK")?.label).toBe(
			"科索沃",
		);
		expect(() =>
			service.save("writer", {
				section: "COUNTRY",
				version: 0,
				values: ["ASIA"],
			}),
		).toThrow("匹配值不属于当前分类目录");
		expect(() =>
			service.save("writer", {
				section: "COUNTRY",
				version: 0,
				values: ["unknown"],
			}),
		).toThrow("匹配值不属于当前分类目录");
		expect(() =>
			service.save("writer", {
				section: "CUSTOMER_TYPE",
				version: 0,
				values: ["unknown"],
			}),
		).toThrow("匹配值不属于当前分类目录");
		expect(() =>
			service.save("writer", {
				section: "COMPANY_SIZE",
				version: 0,
				values: ["59"],
			}),
		).toThrow("匹配值不属于当前分类目录");
		expect(
			(await service.read("reader")).map((row) => ({
				section: row.section,
				values: row.values,
				version: row.version,
			})),
		).toEqual(
			["COUNTRY", "CUSTOMER_TYPE", "PRODUCT", "COMPANY_SIZE"].map(
				(section) => ({ section, values: [], version: 0 }),
			),
		);
		const input = {
			section: "COUNTRY" as const,
			version: 0,
			values: ["US", "CN"],
		};
		await expect(service.save("reader", input)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await client.accessAudit.count()).toBe(0);
		const saved = await service.save("writer", input);
		expect(saved.values).toEqual(["CN", "US"]);
		expect(saved.version).toBe(1);
		expect(
			await service.save("writer", {
				...input,
				version: 1,
				values: ["CN", "US"],
			}),
		).toEqual(saved);
		expect(await client.accessAudit.count()).toBe(1);
		await expect(service.save("writer", input)).rejects.toBeInstanceOf(
			ConflictException,
		);
		connections.length = 0;
		const concurrent = await Promise.allSettled([
			service.save("writer", { ...input, version: 1, values: ["JP"] }),
			service.save("writer", { ...input, version: 1, values: ["DE"] }),
		]);
		expect(new Set(connections).size).toBe(2);
		expect(
			concurrent.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			concurrent.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect(await client.accessAudit.count()).toBe(2);
		expect(
			(await service.read("reader")).find((row) => row.section === "COUNTRY")
				?.version,
		).toBe(2);
		await service.save("writer", {
			section: "COMPANY_SIZE",
			version: 0,
			values: ["60-149"],
		});
		await service.save("writer", {
			section: "COUNTRY",
			version: 2,
			values: [],
		});
		expect(
			(await service.read("reader")).find(
				(row) => row.section === "COMPANY_SIZE",
			)?.values,
		).toEqual(["60-149"]);
		await client.$executeRawUnsafe(
			`ALTER TABLE "${schema}"."accessAudit" ADD CONSTRAINT matching_audit_failure CHECK ("targetId" <> 'CUSTOMER_TYPE')`,
		);
		await expect(
			service.save("writer", {
				section: "CUSTOMER_TYPE",
				version: 0,
				values: ["分销商"],
			}),
		).rejects.toThrow("matching_audit_failure");
		expect(
			await client.customerMatchingSettings.findUnique({
				where: { section: "CUSTOMER_TYPE" },
			}),
		).toBeNull();
		expect(await client.accessAudit.count()).toBe(4);
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [{ resource: "settings", action: "read", scope: "all" }],
			},
		});
		await expect(
			service.save("writer", { section: "COUNTRY", version: 3, values: [] }),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await client.accessAudit.count()).toBe(4);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: [] },
		});
		await expect(service.catalog("reader")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(service.read("reader")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: {
				grants: [{ resource: "settings", action: "read", scope: "all" }],
			},
		});
		await client.user.update({
			where: { id: "reader" },
			data: { disabledAt: new Date() },
		});
		await expect(service.read("reader")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(service.catalog("reader")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
	} finally {
		await client.$disconnect();
		await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
		const rows = await db.$queryRaw<
			Array<{ count: bigint }>
		>`SELECT count(*) FROM pg_namespace WHERE nspname=${schema}`;
		expect(rows[0]?.count).toBe(0n);
	}
}, 30000);
