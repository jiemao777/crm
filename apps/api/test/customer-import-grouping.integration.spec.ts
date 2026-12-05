import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { utils, write } from "xlsx";
import { AccessService } from "../src/access/access.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

test("imports grouped contacts transactionally, across batches and within fresh permissions", async () => {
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
		await useEmptyCustomerFieldCatalog(db);
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Fixture",
				slug: "fixture",
				createdAt: new Date(),
			},
		});
		await db.user.createMany({
			data: ["fixture", "other"].map((id) => ({
				id,
				name: id,
				email: `${id}@example.invalid`,
			})),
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
		const grants = ["company", "contact"].flatMap((resource) =>
			["read", "create", "update"].map((action) => ({
				resource,
				action,
				scope: "own",
			})),
		);
		await db.accessRole.create({
			data: { id: "fixture-role", name: "Fixture role", grants },
		});
		await db.accessMember.create({
			data: { userId: "fixture", roleIds: ["fixture-role"] },
		});
		const access = new AccessService(db);
		const service = new CustomerImportService(db, access);
		const writer = new CustomerImportWriterService(db, access);
		const companyEvents: string[] = [];
		const contactEvents: string[] = [];
		const runner = new CustomerImportRunnerService(db, access, writer, {
			companyCreated: async (id: string) => {
				companyEvents.push(id);
			},
			contactCreated: async (id: string) => {
				contactEvents.push(id);
			},
		} as never);
		const mapping = [
			{ field: "name" as const, column: 0 },
			{ field: "domain" as const, column: 1 },
			{ field: "contactFirstName" as const, column: 2 },
			{ field: "contactEmail" as const, column: 3 },
		];
		const start = async (csv: string) => {
			const input = { csv, mapping };
			const preview = await service.preview("fixture", input);
			return service.start("fixture", {
				...input,
				requestId: crypto.randomUUID(),
				expectedValidRecordNumbers: preview.rows
					.filter((row) => row.valid)
					.map((row) => row.recordNumber),
			});
		};
		for (const type of ["xls", "xlsx"] as const) {
			const book = utils.book_new();
			utils.book_append_sheet(
				book,
				utils.aoa_to_sheet([
					["Name", "Domain", "Contact", "Email"],
					[
						`${type} grouped`,
						`${type}.example.test`,
						"First",
						`first@${type}.example.test`,
					],
					[
						`${type} grouped`,
						`${type}.example.test`,
						"Second",
						`second@${type}.example.test`,
					],
				]),
				"Customers",
			);
			const input = {
				file: {
					name: `fixture.${type}`,
					base64: Buffer.from(
						write(book, { type: "buffer", bookType: type }),
					).toString("base64"),
				},
				mapping,
			};
			const preview = await service.preview("fixture", input);
			expect(preview.valid).toBe(2);
			expect(preview.rows[1]?.data?.groupRootRecordNumber).toBe(2);
			await db.customerCapacityLimit.upsert({
				where: { userId: "fixture" },
				create: { userId: "fixture", quantity: companyEvents.length + 1 },
				update: { quantity: companyEvents.length + 1 },
			});
			const request = {
				...input,
				requestId: crypto.randomUUID(),
				expectedValidRecordNumbers: [2, 3],
			};
			const job = await service.start("fixture", request);
			expect((await runner.run("fixture", job.id)).imported).toBe(2);
			const company = await db.company.findFirstOrThrow({
				where: { name: `${type} grouped` },
			});
			const rows = await db.customerImportRow.findMany({
				where: { jobId: job.id },
				orderBy: { recordNumber: "asc" },
			});
			expect(rows.map((row) => row.companyId)).toEqual([
				company.id,
				company.id,
			]);
			expect(await db.contact.count({ where: { companyId: company.id } })).toBe(
				2,
			);
			expect(company.primaryContactId).toBe(rows[0]?.contactId ?? null);
			expect((await service.job("fixture", job.id)).rows[1]?.companyId).toBe(
				company.id,
			);
			expect((await service.start("fixture", request)).id).toBe(job.id);
			await runner.run("fixture", job.id);
			expect(await db.company.count()).toBe(companyEvents.length);
			expect(contactEvents.length).toBe(companyEvents.length * 2);
		}
		expect(companyEvents.length).toBe(2);
		await db.customerCapacityLimit.delete({ where: { userId: "fixture" } });
		const batchCsv = (name: string, domain: string) =>
			"Name,Domain,Contact,Email\n" +
			Array.from(
				{ length: 26 },
				(_, index) =>
					`${name},${domain},Contact ${index},contact${index}@${domain}`,
			).join("\n");
		const batchJob = await start(
			batchCsv("Batch fixture", "batch.example.test"),
		);
		expect((await runner.run("fixture", batchJob.id)).pending).toBe(1);
		expect(await db.company.count({ where: { name: "Batch fixture" } })).toBe(
			1,
		);
		expect((await runner.run("fixture", batchJob.id)).imported).toBe(26);
		expect(companyEvents.length).toBe(3);
		expect(contactEvents.length).toBe(30);
		const deniedJob = await start(
			batchCsv("Permission fixture", "permission.example.test"),
		);
		await runner.run("fixture", deniedJob.id);
		await db.accessRole.update({
			where: { id: "fixture-role" },
			data: {
				grants: grants.filter(
					(grant) => grant.resource !== "contact" || grant.action !== "create",
				),
			},
		});
		await expect(runner.run("fixture", deniedJob.id)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(
			await db.contact.count({
				where: { company: { name: "Permission fixture" } },
			}),
		).toBe(25);
		expect((await service.job("fixture", deniedJob.id)).rows[25]?.status).toBe(
			"PENDING",
		);
		await db.accessRole.update({
			where: { id: "fixture-role" },
			data: {
				grants: grants.filter(
					(grant) => grant.resource !== "company" || grant.action !== "read",
				),
			},
		});
		await expect(runner.run("fixture", deniedJob.id)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(
			await db.contact.count({
				where: { company: { name: "Permission fixture" } },
			}),
		).toBe(25);
		await db.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants },
		});
		await runner.run("fixture", deniedJob.id);
		expect(
			await db.contact.count({
				where: { company: { name: "Permission fixture" } },
			}),
		).toBe(26);
		const transferJob = await start(
			batchCsv("Transfer fixture", "transfer.example.test"),
		);
		await runner.run("fixture", transferJob.id);
		await db.company.updateMany({
			where: { name: "Transfer fixture" },
			data: { ownerId: "other" },
		});
		await runner.run("fixture", transferJob.id);
		expect(
			(await service.job("fixture", transferJob.id)).rows[25]?.status,
		).toBe("FAILED");
		expect(
			await db.contact.count({
				where: { company: { name: "Transfer fixture" } },
			}),
		).toBe(25);
		const publicJob = await start(
			batchCsv("Pool fixture", "pool.example.test"),
		);
		await runner.run("fixture", publicJob.id);
		await db.company.updateMany({
			where: { name: "Pool fixture" },
			data: { poolState: "PUBLIC", ownerId: null, poolEnteredAt: new Date() },
		});
		await runner.run("fixture", publicJob.id);
		expect((await service.job("fixture", publicJob.id)).rows[25]?.status).toBe(
			"FAILED",
		);
		expect(
			await db.contact.count({ where: { company: { name: "Pool fixture" } } }),
		).toBe(25);
		const rollbackJob = await start(
			"Name,Domain,Contact,Email\nRollback fixture,rollback.example.test,First,first@rollback.example.test\nRollback fixture,rollback.example.test,Reject,reject@rollback.example.test",
		);
		await db.$executeRawUnsafe(
			"ALTER TABLE contact ADD CONSTRAINT fixture_contact_reject CHECK (\"firstName\" <> 'Reject')",
		);
		await expect(runner.run("fixture", rollbackJob.id)).rejects.toThrow();
		expect(
			await db.company.count({ where: { name: "Rollback fixture" } }),
		).toBe(1);
		expect(
			await db.contact.count({
				where: { company: { name: "Rollback fixture" } },
			}),
		).toBe(1);
		expect((await service.job("fixture", rollbackJob.id)).rows[1]?.status).toBe(
			"PENDING",
		);
		await db.$executeRawUnsafe(
			"ALTER TABLE contact DROP CONSTRAINT fixture_contact_reject",
		);
		await runner.run("fixture", rollbackJob.id);
		expect(
			await db.contact.count({
				where: { company: { name: "Rollback fixture" } },
			}),
		).toBe(2);
		const rollbackCompany = await db.company.findFirstOrThrow({
			where: { name: "Rollback fixture" },
		});
		expect(companyEvents.filter((id) => id === rollbackCompany.id).length).toBe(
			1,
		);
		const existing = await db.company.create({
			data: {
				name: "Existing fixture",
				domain: "existing.example.test",
				customerType: "CUSTOMER",
				ownerId: "fixture",
			},
		});
		const failedJob = await start(
			"Name,Domain,Contact,Email\nExisting fixture,existing.example.test,First,first@existing.example.test\nExisting fixture,existing.example.test,Second,second@existing.example.test",
		);
		expect((await runner.run("fixture", failedJob.id)).failed).toBe(2);
		expect(await db.contact.count({ where: { companyId: existing.id } })).toBe(
			0,
		);
		await db.customerIntakeBlacklist.create({
			data: {
				kind: "EMAIL",
				value: "blocked@regroup.example.test",
				createdById: "fixture",
			},
		});
		const promoted = await start(
			"Name,Domain,Contact,Email\nRegroup fixture,regroup.example.test,Blocked,blocked@regroup.example.test\nRegroup fixture,regroup.example.test,Allowed,allowed@regroup.example.test\nRegroup fixture,regroup.example.test,Next,next@regroup.example.test",
		);
		expect((await runner.run("fixture", promoted.id)).imported).toBe(2);
		expect(await db.company.count({ where: { name: "Regroup fixture" } })).toBe(
			1,
		);
		expect(
			await db.contact.count({
				where: { company: { name: "Regroup fixture" } },
			}),
		).toBe(2);
		await db.customerTag.create({
			data: {
				id: "group-tag",
				name: "Group tag",
				scope: "COMPANY",
				color: "#000000",
				createdById: "fixture",
			},
		});
		const taggedInput = {
			csv: "Name,Domain,Contact,Email,Tags\nTagged fixture,tagged.example.test,,,Group tag\nTagged fixture,tagged.example.test,First,first@tagged.example.test,Group tag\nTagged fixture,tagged.example.test,Second,second@tagged.example.test,Group tag",
			mapping: [...mapping, { field: "tagNames" as const, column: 4 }],
		};
		const taggedJob = await service.start("fixture", {
			...taggedInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2, 3, 4],
		});
		expect((await runner.run("fixture", taggedJob.id)).imported).toBe(3);
		const taggedCompany = await db.company.findFirstOrThrow({
			where: { name: "Tagged fixture" },
		});
		expect(
			await db.customerTagAssignment.count({
				where: { companyId: taggedCompany.id },
			}),
		).toBe(1);
		const firstContact = await db.contact.findFirstOrThrow({
			where: { companyId: taggedCompany.id, firstName: "First" },
		});
		expect(taggedCompany.primaryContactId).toBe(firstContact.id);
		expect(companyEvents.filter((id) => id === taggedCompany.id).length).toBe(
			1,
		);
	} finally {
		await db.$disconnect();
	}
}, 60000);
