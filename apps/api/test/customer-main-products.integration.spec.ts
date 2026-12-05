import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { CompaniesService } from "../src/companies/companies.service";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

test("real customer category writes preserve identities and audit snapshots and enforce fresh permissions with rollback", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw new Error("Isolated customer category database required");
	const schema = "public";
	address.searchParams.set("options", `-c search_path=${schema},public`);
	const log: Prisma.LogDefinition[] = [];
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
		log,
	});
	let agentCalls = 0;
	const service = new CompaniesService(
		client,
		{
			companyCreated: async () => {
				agentCalls++;
			},
		} as never,
		{ isQueued: async () => false } as never,
		{ backfill: async () => {} } as never,
		null as never,
		null as never,
	);
	try {
		const context = await client.$queryRaw<
			Array<{ name: string }>
		>`SELECT current_schema() AS name`;
		expect(context[0]?.name).toBe(schema);
		const columns = await client.$queryRaw<
			Array<{ present: boolean }>
		>`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=${schema} AND table_name='company' AND column_name='mainProductCategoryIds') AS present`;
		if (!columns[0]?.present)
			await client.$executeRawUnsafe(
				await readFile(
					new URL(
						"../../../packages/db/prisma/migrations/20261012130000_customer_main_product_categories/migration.sql",
						import.meta.url,
					),
					"utf8",
				),
			);
		await client.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Isolated fixture",
				slug: "isolated-fixture",
				createdAt: new Date(),
			},
		});
		await client.user.createMany({
			data: ["writer", "reader"].map((id) => ({
				id,
				name: `Fixture ${id}`,
				email: `${id}@example.invalid`,
			})),
		});
		await client.member.createMany({
			data: ["writer", "reader"].map((id) => ({
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			})),
		});
		await client.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await client.accessRole.createMany({
			data: [
				{
					id: "writer-role",
					name: "Fixture writer",
					grants: ["read", "create", "update"].map((action) => ({
						resource: "company",
						action,
						scope: "all",
					})),
				},
				{
					id: "reader-role",
					name: "Fixture reader",
					grants: [{ resource: "company", action: "read", scope: "all" }],
				},
			],
		});
		await client.accessMember.createMany({
			data: ["writer", "reader"].map((id) => ({
				userId: id,
				roleIds: [`${id}-role`],
			})),
		});
		expect((await service.mainProductCatalog("reader")).nodes).toHaveLength(
			11338,
		);
		const values = ["32", "2/190001525", "2/190001524", "1"];
		const created = await service.create(
			{
				name: "Isolated category fixture",
				shortName: "Original short",
				customerNumber: "000123",
				address: "First\nSecond",
				fax: "  +86 020 001234  ",
				productInterest: "independent free text",
				mainProductCategoryIds: values,
			},
			"writer",
		);
		expect(agentCalls).toBe(1);
		const stored = await client.company.findUniqueOrThrow({
			where: { id: created.id },
		});
		expect(stored.mainProductCategoryIds).toEqual(values);
		expect(stored.productInterest).toBe("independent free text");
		expect(stored).toMatchObject({
			shortName: "Original short",
			customerNumber: "000123",
			address: "First\nSecond",
			fax: "+86 020 001234",
		});
		const detail = await service.byId(created.id, "reader");
		expect(detail).toMatchObject({
			shortName: "Original short",
			customerNumber: "000123",
			address: "First\nSecond",
			fax: "+86 020 001234",
		});
		expect(detail.mainProducts.map((item) => item.value)).toEqual(values);
		expect(detail.mainProducts.map((item) => item.label)).toEqual([
			"过剩库存",
			"豆制品",
			"豆制品",
			"农业",
		]);
		expect(detail.mainProducts[1]?.path).toEqual(["食品及饮料", "豆制品"]);
		const initial = await client.customerHistoryEvent.findFirstOrThrow({
			where: { companyId: created.id },
		});
		expect(initial.changes).toEqual([
			{
				field: "mainProductCategoryIds",
				before: [],
				after: values,
				beforeProductPaths: [],
				afterProductPaths: [
					"过剩库存",
					"食品及饮料 / 豆制品",
					"食品及饮料 / 豆制品",
					"农业",
				],
			},
		]);
		await service.update(
			created.id,
			{
				name: "Renamed fixture",
				shortName: "Updated short",
				customerNumber: "000456",
				address: "New first\nNew second",
				fax: "001234 ext 9",
			},
			"writer",
		);
		expect(
			await client.company.findUniqueOrThrow({ where: { id: created.id } }),
		).toMatchObject({
			shortName: "Updated short",
			customerNumber: "000456",
			address: "New first\nNew second",
			fax: "001234 ext 9",
		});
		const edited = await client.customerHistoryEvent.findFirstOrThrow({
			where: { companyId: created.id, id: { not: initial.id } },
			orderBy: { createdAt: "desc" },
		});
		expect(edited.changes).toEqual(
			expect.arrayContaining([
				{
					field: "shortName",
					before: "Original short",
					after: "Updated short",
				},
				{ field: "customerNumber", before: "000123", after: "000456" },
				{ field: "fax", before: "+86 020 001234", after: "001234 ext 9" },
				{
					field: "address",
					before: "First\nSecond",
					after: "New first\nNew second",
				},
			]),
		);
		expect(
			(await client.company.findUniqueOrThrow({ where: { id: created.id } }))
				.mainProductCategoryIds,
		).toEqual(values);
		await service.update(created.id, { mainProductCategoryIds: [] }, "writer");
		expect(
			(await client.company.findUniqueOrThrow({ where: { id: created.id } }))
				.mainProductCategoryIds,
		).toEqual([]);
		await service.update(
			created.id,
			{ mainProductCategoryIds: values },
			"writer",
		);
		const beforeFailure = await client.customerHistoryEvent.count({
			where: { companyId: created.id },
		});
		await client.$executeRawUnsafe(
			`ALTER TABLE "${schema}"."customerHistoryEvent" ADD CONSTRAINT reject_main_product_fixture CHECK (false) NOT VALID`,
		);
		await expect(
			service.update(
				created.id,
				{
					mainProductCategoryIds: ["32"],
					shortName: "Rejected short",
					address: "Rejected address",
					fax: "Rejected fax",
					customerNumber: "999",
				},
				"writer",
			),
		).rejects.toThrow();
		expect(
			(await client.company.findUniqueOrThrow({ where: { id: created.id } }))
				.mainProductCategoryIds,
		).toEqual(values);
		expect(
			await client.customerHistoryEvent.count({
				where: { companyId: created.id },
			}),
		).toBe(beforeFailure);
		expect(
			await client.company.findUniqueOrThrow({ where: { id: created.id } }),
		).toMatchObject({
			shortName: "Updated short",
			customerNumber: "000456",
			address: "New first\nNew second",
		});
		expect(
			(await client.company.findUniqueOrThrow({ where: { id: created.id } }))
				.fax,
		).toBe("001234 ext 9");
		await client.$executeRawUnsafe(
			`ALTER TABLE "${schema}"."customerHistoryEvent" DROP CONSTRAINT reject_main_product_fixture`,
		);
		await service.update(
			created.id,
			{ shortName: "", customerNumber: "", address: "", fax: "" },
			"writer",
		);
		expect(
			await client.company.findUniqueOrThrow({ where: { id: created.id } }),
		).toMatchObject({
			shortName: null,
			customerNumber: null,
			address: null,
			fax: null,
		});
		await client.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: [{ resource: "company", action: "read", scope: "all" }] },
		});
		await expect(
			service.update(created.id, { mainProductCategoryIds: [] }, "writer"),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			service.update(
				created.id,
				{
					shortName: "Denied short",
					customerNumber: "999",
					address: "Denied address",
					fax: "Denied fax",
				},
				"writer",
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			await client.company.findUniqueOrThrow({ where: { id: created.id } }),
		).toMatchObject({
			shortName: null,
			customerNumber: null,
			address: null,
			fax: null,
		});
		await expect(
			service.create(
				{ name: "Denied fixture", mainProductCategoryIds: [] },
				"writer",
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await client.company.count()).toBe(1);
		expect(
			(await client.company.findUniqueOrThrow({ where: { id: created.id } }))
				.mainProductCategoryIds,
		).toEqual(values);
		await client.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: [] },
		});
		await expect(service.mainProductCatalog("reader")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
	} finally {
		await client.$disconnect();
	}
}, 60000);
