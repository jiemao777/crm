import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { utils, write } from "xlsx";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { ContactsService } from "../src/contacts/contacts.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

test("real Excel previews and imports, 10000-row durable tasks, cancellation and revoked create permissions in an owned database", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const log: Prisma.LogDefinition[] = [];
	const db = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log,
	});
	try {
		expect(await db.company.count()).toBe(0);
		const columns = await db.$queryRaw<
			Array<{ present: boolean }>
		>`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='company' AND column_name='mainProductCategoryIds') AS present`;
		if (!columns[0]?.present)
			await db.$executeRawUnsafe(
				await readFile(
					new URL(
						"../../../packages/db/prisma/migrations/20261012130000_customer_main_product_categories/migration.sql",
						import.meta.url,
					),
					"utf8",
				),
			);
		await useEmptyCustomerFieldCatalog(db);
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Fixture",
				slug: "fixture",
				createdAt: new Date(),
			},
		});
		await db.user.create({
			data: {
				id: "fixture",
				name: "Fixture",
				email: "fixture@example.invalid",
			},
		});
		await db.member.create({
			data: {
				id: "fixture",
				userId: "fixture",
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		await db.accessRole.create({
			data: {
				id: "fixture-role",
				name: "Fixture role",
				grants: ["company", "contact"].flatMap((resource) =>
					(resource === "contact"
						? ["read", "create", "update"]
						: ["read", "create", "update"]
					).map((action) => ({
						resource,
						action,
						scope: "all",
					})),
				),
			},
		});
		await db.accessMember.create({
			data: { userId: "fixture", roleIds: ["fixture-role"] },
		});
		const access = new AccessService(db);
		const service = new CustomerImportService(db, access);
		const writer = new CustomerImportWriterService(db, access);
		const contacts = new ContactsService(
			db,
			{} as never,
			{} as never,
			{} as never,
			{} as never,
		);
		let agentCalls = 0;
		const runner = new CustomerImportRunnerService(db, access, writer, {
			companyCreated: async () => {
				agentCalls++;
			},
			contactCreated: async () => {},
		} as never);
		await db.customerStage.create({
			data: { id: "fixture-stage", name: "Negotiation", color: "#000000" },
		});
		await db.customerTag.createMany({
			data: [
				{
					id: "team-tag",
					name: "Team fixture",
					scope: "COMPANY",
					ownerId: null,
				},
				{
					id: "private-tag",
					name: "Personal fixture",
					scope: "PRIVATE",
					ownerId: "fixture",
				},
				{
					id: "hidden-tag",
					name: "Hidden fixture",
					scope: "PRIVATE",
					ownerId: "other",
				},
				{
					id: "duplicate-team-tag",
					name: "Duplicate fixture",
					scope: "COMPANY",
					ownerId: null,
				},
				{
					id: "duplicate-private-tag",
					name: "duplicate fixture",
					scope: "PRIVATE",
					ownerId: "fixture",
				},
			].map((tag) => ({
				...tag,
				scope: tag.scope as "COMPANY" | "PRIVATE",
				color: "#000000",
				createdById: "fixture",
			})),
		});
		for (const type of ["xls", "xlsx"] as const) {
			const workbook = utils.book_new();
			utils.book_append_sheet(
				workbook,
				utils.aoa_to_sheet([
					[
						"Name",
						"Interest",
						"Website",
						"Country",
						"Phone",
						"Notes",
						"Contact",
						"Title",
						"LinkedIn",
						"Twitter",
						"Stage",
						"Facebook",
						"Gender",
						"Contact notes",
						"Short name",
						"Number",
						"Address",
						"Tags",
						"Fax",
					],
					[
						`${type} company`,
						"independent free text",
						`${type}.example.test/path`,
						type === "xls" ? "chn" : "XKS",
						"00123",
						"First\nSecond",
						"Buyer",
						"Manager",
						"https://linkedin.com/in/fixture",
						"https://twitter.com/fixture",
						" negotiation ",
						"https://www.facebook.com/fixture/",
						"男",
						"Contact first line\nContact second line",
						"Fixture short name",
						"000123",
						"Address first line\nAddress second line",
						"Team fixture;Personal fixture;Team fixture",
						"  +86 020 001234  ",
					],
				]),
				"Customers",
			);
			const worksheet = workbook.Sheets.Customers;
			if (!worksheet) throw Error("Fixture worksheet missing");
			worksheet.P2 = { t: "n", v: 123, z: "000000" };
			const file = {
				name: `customers.${type}`,
				base64: write(workbook, {
					type: "buffer",
					bookType: type === "xls" ? "biff8" : "xlsx",
				}).toString("base64"),
			};
			const mapping = [
				{ field: "name" as const, column: 0 },
				{ field: "productInterest" as const, column: 1 },
				{ field: "website" as const, column: 2 },
				{ field: "country" as const, column: 3 },
				{ field: "phone" as const, column: 4 },
				{ field: "description" as const, column: 5 },
				{ field: "contactFirstName" as const, column: 6 },
				{ field: "contactTitle" as const, column: 7 },
				{ field: "contactLinkedinUrl" as const, column: 8 },
				{ field: "contactTwitterUrl" as const, column: 9 },
				{ field: "customerStageName" as const, column: 10 },
				{ field: "contactFacebookUrl" as const, column: 11 },
				{ field: "contactGender" as const, column: 12 },
				{ field: "contactNotes" as const, column: 13 },
				{ field: "shortName" as const, column: 14 },
				{ field: "customerNumber" as const, column: 15 },
				{ field: "address" as const, column: 16 },
				{ field: "tagNames" as const, column: 17 },
				{ field: "fax" as const, column: 18 },
			];
			expect(await service.inspect("fixture", { file })).toEqual({
				customFields: [],
				headers: [
					"Name",
					"Interest",
					"Website",
					"Country",
					"Phone",
					"Notes",
					"Contact",
					"Title",
					"LinkedIn",
					"Twitter",
					"Stage",
					"Facebook",
					"Gender",
					"Contact notes",
					"Short name",
					"Number",
					"Address",
					"Tags",
					"Fax",
				],
				total: 1,
			});
			const preview = await service.preview("fixture", { file, mapping });
			expect(preview.valid).toBe(1);
			const oversizedFax = await service.preview("fixture", {
				csv: `Name,Fax\nOversized fax,${"x".repeat(201)}\n`,
				mapping: [
					{ field: "name", column: 0 },
					{ field: "fax", column: 1 },
				],
			});
			expect(oversizedFax.valid).toBe(0);
			expect(oversizedFax.rows[0]?.valid).toBe(false);
			const request = {
				file,
				mapping,
				requestId: crypto.randomUUID(),
				expectedValidRecordNumbers: [2],
			};
			const job = await service.start("fixture", request);
			expect((await service.start("fixture", request)).id).toBe(job.id);
			await runner.run("fixture", job.id);
			expect((await service.job("fixture", job.id)).status).toBe("COMPLETED");
			expect(
				(
					await db.company.findFirstOrThrow({
						where: { name: `${type} company` },
					})
				).productInterest,
			).toBe("independent free text");
			const saved = await db.company.findFirstOrThrow({
				where: { name: `${type} company` },
			});
			expect(
				await db.customerTagAssignment.findMany({
					where: { companyId: saved.id },
					orderBy: { tagId: "asc" },
					select: { tagId: true, createdById: true },
				}),
			).toEqual([
				{ tagId: "private-tag", createdById: "fixture" },
				{ tagId: "team-tag", createdById: "fixture" },
			]);
			expect(saved).toMatchObject({
				website: `https://${type}.example.test/path`,
				country: type === "xls" ? "中国" : "科索沃",
				countryCode: type === "xls" ? "CN" : "XK",
				phone: "00123",
				fax: "+86 020 001234",
				description: "First\nSecond",
				customerStageId: "fixture-stage",
				shortName: "Fixture short name",
				customerNumber: "000123",
				address: "Address first line\nAddress second line",
			});
			expect(
				await db.contact.findFirstOrThrow({ where: { companyId: saved.id } }),
			).toMatchObject({
				firstName: "Buyer",
				title: "Manager",
				linkedinUrl: "https://linkedin.com/in/fixture",
				twitterUrl: "https://twitter.com/fixture",
				facebookUrl: "https://www.facebook.com/fixture/",
				gender: "男",
				notes: "Contact first line\nContact second line",
			});
			const importedContact = await db.contact.findFirstOrThrow({
				where: { companyId: saved.id },
			});
			const context = await access.requestContext(
				"fixture",
				"contacts.update",
				true,
			);
			if (!context) throw Error("Permission context required");
			await withAccess(context, () =>
				contacts.update(
					importedContact.id,
					{
						notes: "Edited first\nEdited second",
						gender: "女",
						facebookUrl: "https://facebook.com/edited",
					},
					"fixture",
				),
			);
			expect(
				await db.contact.findUniqueOrThrow({
					where: { id: importedContact.id },
				}),
			).toMatchObject({
				notes: "Edited first\nEdited second",
				gender: "女",
				facebookUrl: "https://facebook.com/edited",
			});
			await withAccess(context, () =>
				contacts.update(
					importedContact.id,
					{ notes: "", gender: "", facebookUrl: "" },
					"fixture",
				),
			);
			expect(
				await db.contact.findUniqueOrThrow({
					where: { id: importedContact.id },
				}),
			).toMatchObject({ notes: null, gender: null, facebookUrl: null });
		}
		expect(agentCalls).toBe(2);
		const tagged = {
			csv: "Name,Tags\nPending tag fixture,Team fixture",
			mapping: [
				{ field: "name" as const, column: 0 },
				{ field: "tagNames" as const, column: 1 },
			],
		};
		for (const tag of [
			"Hidden fixture",
			"Missing fixture",
			"Duplicate fixture",
		])
			expect(
				(
					await service.preview("fixture", {
						...tagged,
						csv: `Name,Tags\nRejected fixture,${tag}`,
					})
				).valid,
			).toBe(0);
		const changedTagJob = await service.start("fixture", {
			...tagged,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await db.customerTag.update({
			where: { id: "team-tag" },
			data: { version: { increment: 1 }, name: "Changed team fixture" },
		});
		await runner.run("fixture", changedTagJob.id);
		expect(
			(
				await db.customerImportRow.findFirstOrThrow({
					where: { jobId: changedTagJob.id },
				})
			).errors,
		).toContain("标签配置或可见范围已变化，请重新预览后导入");
		expect(await db.company.count()).toBe(2);
		const rollbackTagJob = await service.start("fixture", {
			...tagged,
			csv: "Name,Tags\nRollback tag fixture,Changed team fixture",
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await db.$executeRawUnsafe(
			'ALTER TABLE "customerTagAssignment" ADD CONSTRAINT reject_import_tag_fixture CHECK (false) NOT VALID',
		);
		await expect(runner.run("fixture", rollbackTagJob.id)).rejects.toThrow();
		expect(await db.company.count()).toBe(2);
		expect(await db.customerTagAssignment.count()).toBe(4);
		await db.$executeRawUnsafe(
			'ALTER TABLE "customerTagAssignment" DROP CONSTRAINT reject_import_tag_fixture',
		);
		const privateTagJob = await service.start("fixture", {
			...tagged,
			csv: "Name,Tags\nPrivate changed fixture,Personal fixture",
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await db.customerTag.update({
			where: { id: "private-tag" },
			data: { ownerId: "other", version: { increment: 1 } },
		});
		await runner.run("fixture", privateTagJob.id);
		expect(
			(
				await db.customerImportRow.findFirstOrThrow({
					where: { jobId: privateTagJob.id },
				})
			).status,
		).toBe("FAILED");
		expect(await db.company.count()).toBe(2);
		const deniedTagJob = await service.start("fixture", {
			...tagged,
			csv: "Name,Tags\nRevoked tag fixture,Changed team fixture",
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		const stageInput = {
			csv: "Name,Stage\nPending fixture,Negotiation",
			mapping: [
				{ field: "name" as const, column: 0 },
				{ field: "customerStageName" as const, column: 1 },
			],
		};
		const pendingStage = await service.start("fixture", {
			...stageInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await db.customerStage.update({
			where: { id: "fixture-stage" },
			data: { version: { increment: 1 }, name: "Changed fixture" },
		});
		await runner.run("fixture", pendingStage.id);
		expect(await db.company.count()).toBe(2);
		expect(
			(
				await db.customerImportRow.findFirstOrThrow({
					where: { jobId: pendingStage.id },
				})
			).errors,
		).toContain("客户阶段配置已变化，请重新预览后导入");
		expect((await service.preview("fixture", stageInput)).valid).toBe(0);
		await db.customerStage.create({
			data: {
				id: "duplicate-stage",
				name: "changed fixture",
				color: "#000000",
			},
		});
		expect(
			(
				await service.preview("fixture", {
					...stageInput,
					csv: "Name,Stage\nDuplicate fixture,Changed fixture",
				})
			).valid,
		).toBe(0);
		await db.accessRole.update({
			where: { id: "fixture-role" },
			data: {
				grants: ["read", "create"].map((action) => ({
					resource: "company",
					action,
					scope: "all",
				})),
			},
		});
		await expect(
			service.preview("fixture", {
				...tagged,
				csv: "Name,Tags\nDenied tag fixture,Changed team fixture",
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(runner.run("fixture", deniedTagJob.id)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await db.company.count()).toBe(2);
		expect(await db.customerTagAssignment.count()).toBe(4);
		await expect(
			service.preview("fixture", {
				csv: "Name,Contact,Title\nDenied,Buyer,Manager",
				mapping: [
					{ field: "name", column: 0 },
					{ field: "contactFirstName", column: 1 },
					{ field: "contactTitle", column: 2 },
				],
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			access.requestContext("fixture", "contacts.update", true),
		).rejects.toBeInstanceOf(ForbiddenException);
		const large = {
			csv:
				"Name\n" +
				Array.from({ length: 10000 }, (_, index) => `Large ${index}`).join(
					"\n",
				),
			mapping: [{ field: "name" as const, column: 0 }],
		};
		const preview = await service.preview("fixture", large);
		expect(preview.valid).toBe(10000);
		const job = await service.start("fixture", {
			...large,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: preview.rows.map((row) => row.recordNumber),
		});
		expect(await db.customerImportRow.count({ where: { jobId: job.id } })).toBe(
			10000,
		);
		await runner.run("fixture", job.id);
		expect(
			await db.customerImportRow.count({
				where: { jobId: job.id, status: "IMPORTED" },
			}),
		).toBe(25);
		await service.cancel("fixture", job.id);
		await expect(runner.run("fixture", job.id)).rejects.toThrow("取消");
		expect(await db.company.count()).toBe(27);
		await db.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants: [{ resource: "company", action: "read", scope: "all" }] },
		});
		await expect(
			service.inspect("fixture", { csv: "Name\nDenied" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			service.start("fixture", {
				csv: "Name\nDenied",
				mapping: [{ field: "name", column: 0 }],
				requestId: crypto.randomUUID(),
				expectedValidRecordNumbers: [2],
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await db.company.count()).toBe(27);
	} finally {
		await db.$disconnect();
	}
}, 60000);
