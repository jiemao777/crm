import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import {
	customerDuplicatePolicy,
	defaultCustomerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import { withAccess } from "../src/access/access-context";
import { CompaniesService } from "../src/companies/companies.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

test("the centralized editor saves owner, classification, region and custom fields in one transaction", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		!isOwnedTestDatabase() &&
		(address.hostname !== "127.0.0.1" ||
			address.port !== "55441" ||
			!/^\/crm_profile_update_test_[a-f0-9]{32}$/.test(address.pathname))
	)
		throw new Error("Owned profile update database required");
	const schema = "public";
	address.searchParams.set("options", `-c search_path=${schema},public`);
	const log: Prisma.LogDefinition[] = [];
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
		log,
	});
	const service = new CompaniesService(
		client,
		{ companyCreated: async () => undefined } as never,
		{ isQueued: async () => false } as never,
		{ backfill: async () => undefined } as never,
		null as never,
		null as never,
	);
	try {
		await useEmptyCustomerFieldCatalog(client);
		await client.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Profile update fixture",
				slug: "profile-update-fixture",
				createdAt: new Date(),
			},
		});
		await client.user.createMany({
			data: [
				{ id: "writer", name: "Writer", email: "writer@example.invalid" },
				{ id: "target", name: "Target", email: "target@example.invalid" },
				{ id: "viewer", name: "Viewer", email: "viewer@example.invalid" },
				{ id: "editor", name: "Editor", email: "editor@example.invalid" },
			],
		});
		await client.member.createMany({
			data: [
				{
					id: "writer-member",
					userId: "writer",
					organizationId: WORKSPACE_ID,
					role: "owner",
					createdAt: new Date(),
				},
				{
					id: "target-member",
					userId: "target",
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
				{
					id: "viewer-member",
					userId: "viewer",
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
				{
					id: "editor-member",
					userId: "editor",
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			],
		});
		await client.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await client.accessRole.create({
			data: {
				id: "viewer-role",
				name: "Viewer",
				grants: [{ resource: "company", action: "read", scope: "all" }],
			},
		});
		await client.accessMember.create({
			data: { userId: "viewer", roleIds: ["viewer-role"] },
		});
		await client.accessRole.create({
			data: {
				id: "editor-role",
				name: "Editor without assignment",
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "update", scope: "all" },
				],
			},
		});
		await client.accessMember.create({
			data: { userId: "editor", roleIds: ["editor-role"] },
		});
		const businessType = await client.customerBusinessType.create({
			data: { name: "进口商", position: 0 },
		});
		const stage = await client.customerStage.create({
			data: { name: "初步接洽", color: "#0A6AFF", position: 0 },
		});
		const [textField, numberField, dateField, optionalField] =
			await Promise.all([
				client.customerFieldDefinition.create({
					data: {
						name: "采购品类",
						normalizedName: "采购品类",
						type: "TEXT",
						required: true,
						createdById: "writer",
					},
				}),
				client.customerFieldDefinition.create({
					data: {
						name: "年采购量",
						normalizedName: "年采购量",
						type: "NUMBER",
						createdById: "writer",
					},
				}),
				client.customerFieldDefinition.create({
					data: {
						name: "验厂日期",
						normalizedName: "验厂日期",
						type: "DATE",
						createdById: "writer",
					},
				}),
				client.customerFieldDefinition.create({
					data: {
						name: "备用说明",
						normalizedName: "备用说明",
						type: "TEXT",
						createdById: "writer",
					},
				}),
			]);
		const company = await client.company.create({
			data: {
				name: "组合保存客户",
				shortName: "旧简称",
				ownerId: "viewer",
				poolState: "PRIVATE",
				customerType: "LEAD",
				country: "美国",
				city: "洛杉矶",
				customFields: {
					[textField.id]: "旧品类",
					[optionalField.id]: "保留我",
				},
			},
		});

		const saved = await service.update(
			company.id,
			{
				name: "组合保存客户改名",
				shortName: "新简称",
				customerType: "BUYER",
				businessTypeId: businessType.id,
				customerStageId: stage.id,
				country: "德国",
				city: "汉堡",
				ownerId: "target",
				customFields: {
					[textField.id]: " 面料 ",
					[numberField.id]: 1500.5,
					[dateField.id]: "2026-05-01",
					[optionalField.id]: null,
				},
			},
			"writer",
		);
		expect(saved).toMatchObject({ id: company.id, name: "组合保存客户改名" });
		const stored = await client.company.findUniqueOrThrow({
			where: { id: company.id },
			select: {
				name: true,
				shortName: true,
				customerType: true,
				country: true,
				city: true,
				ownerId: true,
				businessTypeId: true,
				customerStageId: true,
				customFields: true,
			},
		});
		expect(stored).toMatchObject({
			name: "组合保存客户改名",
			shortName: "新简称",
			customerType: "BUYER",
			country: "德国",
			city: "汉堡",
			ownerId: "target",
			businessTypeId: businessType.id,
			customerStageId: stage.id,
		});
		expect(stored.customFields).toEqual({
			[textField.id]: "面料",
			[numberField.id]: 1500.5,
			[dateField.id]: "2026-05-01",
			[optionalField.id]: null,
		});
		const audit = await client.accessAudit.findFirst({
			where: { targetId: company.id, action: "customer_field.values" },
			orderBy: { id: "desc" },
		});
		expect(audit?.after).toEqual(stored.customFields as never);
		const history = await client.customerHistoryEvent.findFirst({
			where: { companyId: company.id },
			orderBy: { createdAt: "desc" },
		});
		const fields = (
			history?.changes as Array<{ field: string }> | null | undefined
		)?.map((change) => change.field);
		for (const field of [
			"name",
			"shortName",
			"country",
			"city",
			"businessType",
			"stage",
			"owner",
			"customerType",
		])
			expect(fields).toContain(field);

		await expect(
			service.update(
				company.id,
				{ name: "不该保存的改名", customFields: { [textField.id]: null } },
				"writer",
			),
		).rejects.toBeInstanceOf(BadRequestException);
		const afterFailure = await client.company.findUniqueOrThrow({
			where: { id: company.id },
			select: { name: true, customFields: true },
		});
		expect(afterFailure.name).toBe("组合保存客户改名");
		expect(afterFailure.customFields).toEqual(stored.customFields as never);

		await expect(
			service.update(
				company.id,
				{ customFields: { "unknown-field": "x" } },
				"writer",
			),
		).rejects.toBeInstanceOf(BadRequestException);

		const base = defaultCustomerDuplicatePolicy("CUSTOMER");
		await client.customerDuplicateSettings.create({
			data: {
				...customerDuplicatePolicy.parse({
					...base,
					version: 1,
					rules: Object.fromEntries(
						Object.keys(base.rules).map((field) => [
							field,
							field === "name" ? "WARN" : "IGNORE",
						]),
					),
				}),
				updatedById: "writer",
			},
		});
		await client.company.create({
			data: {
				name: "重复名称客户",
				ownerId: "writer",
				poolState: "PRIVATE",
				customerType: "CUSTOMER",
			},
		});
		const rejection = await service
			.update(company.id, { name: "重复名称客户" }, "writer")
			.catch((error: unknown) => error);
		expect(rejection).toBeInstanceOf(ConflictException);
		const duplicate = (rejection as ConflictException).getResponse() as {
			duplicate?: { confirmation?: unknown };
		};
		expect(duplicate.duplicate?.confirmation).toBeTruthy();
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: company.id },
					select: { name: true },
				})
			).name,
		).toBe("组合保存客户改名");
		await service.update(
			company.id,
			{
				name: "重复名称客户",
				duplicateConfirmation: duplicate.duplicate?.confirmation as never,
			},
			"writer",
		);
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: company.id },
					select: { name: true },
				})
			).name,
		).toBe("重复名称客户");

		await expect(
			service.update(company.id, { name: "越权改名" }, "viewer"),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: company.id },
					select: { name: true },
				})
			).name,
		).toBe("重复名称客户");

		const editorContext = {
			userId: "editor",
			grants: [
				{ resource: "company", action: "read", scope: "all" },
				{ resource: "company", action: "update", scope: "all" },
			],
			scopes: { Company: {} },
			writeScopes: { Company: {} },
		} as never;
		await withAccess(editorContext, async () => {
			await service.update(company.id, { name: "编辑者改名" }, "editor");
		});
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: company.id },
					select: { name: true, ownerId: true },
				})
			).name,
		).toBe("编辑者改名");
		await expect(
			withAccess(editorContext, () =>
				service.update(company.id, { ownerId: "viewer" }, "editor"),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		const ownerAfterDeniedAssign = await client.company.findUniqueOrThrow({
			where: { id: company.id },
			select: { ownerId: true },
		});
		expect(ownerAfterDeniedAssign.ownerId).toBe("target");
	} finally {
		await client.$disconnect();
	}
}, 60_000);
