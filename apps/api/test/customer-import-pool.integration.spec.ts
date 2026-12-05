import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { customerImportTargetContext } from "../src/companies/customer-import-access";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { runInRequestContext } from "../src/logging/request-context";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

test("imports directly to the public pool with scoped database guards and fresh permissions", async () => {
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
	const raw = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log,
	});
	const db = accessDatabase(raw);
	try {
		await useEmptyCustomerFieldCatalog(raw);
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Fixture",
				slug: "fixture",
				createdAt: new Date(),
			},
		});
		await raw.user.createMany({
			data: ["fixture", "other"].map((id) => ({
				id,
				name: id,
				email: `${id}@example.invalid`,
			})),
		});
		await raw.member.createMany({
			data: ["fixture", "other"].map((id) => ({
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			})),
		});
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		const grants = [
			...["read", "create", "update"].map((action) => ({
				resource: "customer_pool",
				action,
				scope: "all",
			})),
			{ resource: "contact", action: "create", scope: "own" },
		];
		await raw.accessRole.create({
			data: { id: "fixture-role", name: "Fixture role", grants },
		});
		await raw.accessMember.createMany({
			data: ["fixture", "other"].map((userId) => ({
				userId,
				roleIds: ["fixture-role"],
			})),
		});
		await raw.customerCapacityLimit.create({
			data: { userId: "fixture", quantity: 0 },
		});
		await raw.customerGroup.create({
			data: { id: "group", name: "Pool fixture", createdById: "fixture" },
		});
		await raw.customerTag.create({
			data: {
				id: "tag",
				name: "Tag fixture",
				scope: "COMPANY",
				color: "#000000",
				createdById: "fixture",
			},
		});
		const access = new AccessService(db);
		const service = new CustomerImportService(db, access);
		const writer = new CustomerImportWriterService(db, access);
		const companyEvents: string[] = [];
		const contactEvents: string[] = [];
		if (process.env.AGENT_BRIDGE_SECRET)
			throw Error("External Agent bridge must be disabled for owned tests");
		const trigger = new AgentTriggerService(db);
		const queue = (operation: () => Promise<void>) =>
			runInRequestContext(
				{
					requestId: crypto.randomUUID(),
					method: "POST",
					path: "/owned-import-test",
					userId: "fixture",
				},
				operation,
			);
		const runner = new CustomerImportRunnerService(db, access, writer, {
			companyCreated: async (id: string) => {
				companyEvents.push(id);
				await queue(() =>
					trigger.companyCreated(id, "Owned public import test", {
						requireEnqueue: true,
					}),
				);
			},
			contactCreated: async (id: string) => {
				contactEvents.push(id);
				await queue(() =>
					trigger.contactCreated(id, "Owned public import test", {
						requireEnqueue: true,
					}),
				);
			},
		} as never);
		const middleware = await access.requestContext(
			"fixture",
			"customerImport.preview",
			true,
		);
		if (!middleware) throw Error("Import middleware context required");
		const input = {
			target: "PUBLIC" as const,
			csv: "Name,Group,Contact,Email,Tags\nPublic fixture,Pool fixture,First,first@pool.example.test,Tag fixture\nPublic fixture,Pool fixture,Second,second@pool.example.test,Tag fixture",
			mapping: [
				{ field: "name" as const, column: 0 },
				{ field: "poolGroupName" as const, column: 1 },
				{ field: "contactFirstName" as const, column: 2 },
				{ field: "contactEmail" as const, column: 3 },
				{ field: "tagNames" as const, column: 4 },
			],
		};
		const preview = await withAccess(middleware, () =>
			service.preview("fixture", input),
		);
		expect(preview.valid).toBe(2);
		expect(preview.rows[1]?.data?.groupRootRecordNumber).toBe(2);
		const request = {
			...input,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2, 3],
		};
		const job = await withAccess(middleware, () =>
			service.start("fixture", request),
		);
		expect(
			(await withAccess(middleware, () => runner.run("fixture", job.id)))
				.imported,
		).toBe(2);
		const company = await raw.company.findFirstOrThrow({
			where: { name: "Public fixture" },
		});
		expect(company).toMatchObject({
			poolState: "PUBLIC",
			ownerId: null,
			poolEntryMethod: "MANUAL",
			source: "IMPORT",
		});
		expect(company.poolEnteredAt).not.toBeNull();
		expect(await raw.company.count()).toBe(1);
		expect(await raw.contact.count({ where: { companyId: company.id } })).toBe(
			2,
		);
		expect(
			await raw.customerGroupMembership.findMany({
				select: { companyId: true, groupId: true, createdById: true },
			}),
		).toEqual([
			{ companyId: company.id, groupId: "group", createdById: "fixture" },
		]);
		expect(
			await raw.customerTagAssignment.count({
				where: { companyId: company.id },
			}),
		).toBe(1);
		expect(
			await raw.accessAudit.count({
				where: {
					action: "customer.import.public_create",
					targetId: company.id,
				},
			}),
		).toBe(1);
		const rows = (await service.job("fixture", job.id)).rows;
		expect(company.primaryContactId).toBe(
			(
				await raw.customerImportRow.findFirstOrThrow({
					where: { jobId: job.id, recordNumber: 2 },
				})
			).contactId,
		);
		expect(rows.map((row) => row.companyId)).toEqual([company.id, company.id]);
		expect(companyEvents).toEqual([company.id]);
		expect(contactEvents.length).toBe(2);
		expect(await raw.agentTask.count({ where: { userId: "fixture" } })).toBe(4);
		await withAccess(middleware, () => runner.run("fixture", job.id));
		expect(companyEvents.length).toBe(1);
		expect(contactEvents.length).toBe(2);
		expect(await raw.agentTask.count({ where: { userId: "fixture" } })).toBe(4);
		await expect(
			service.start("fixture", { ...request, target: "PRIVATE" }),
		).rejects.toThrow("不同的导入内容");
		await expect(
			service.preview("fixture", { ...input, target: "PRIVATE" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(service.job("other", job.id)).rejects.toThrow("不存在");
		const unrelated = await raw.company.create({
			data: {
				name: "Unrelated public fixture",
				poolState: "PUBLIC",
				poolEnteredAt: new Date(),
				ownerId: null,
			},
		});
		const targetContext = await customerImportTargetContext(
			db,
			access,
			"fixture",
			"PUBLIC",
		);
		if (!targetContext) throw Error("Pool target context required");
		expect(
			await withAccess(targetContext, () =>
				db.company.findMany({ where: { id: unrelated.id } }),
			),
		).toEqual([]);
		for (const group of ["Unknown fixture", "Duplicate fixture"]) {
			if (group.startsWith("Duplicate"))
				await raw.customerGroup.createMany({
					data: ["duplicate-one", "duplicate-two"].map((id) => ({
						id,
						name: "Duplicate fixture",
						createdById: "fixture",
					})),
				});
			expect(
				(
					await service.preview("fixture", {
						...input,
						csv: `Name,Group,Contact,Email,Tags\nRejected fixture,${group},,,`,
					})
				).valid,
			).toBe(0);
		}
		const pending = await service.start("fixture", {
			...input,
			csv: "Name,Group,Contact,Email,Tags\nChanged fixture,Pool fixture,,,",
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await raw.customerGroup.update({
			where: { id: "group" },
			data: { name: "Changed group", version: { increment: 1 } },
		});
		expect((await runner.run("fixture", pending.id)).failed).toBe(1);
		expect(
			await raw.company.count({ where: { name: "Changed fixture" } }),
		).toBe(0);
		const base = {
			target: "PUBLIC" as const,
			csv: "Name\nDenied fixture",
			mapping: [{ field: "name" as const, column: 0 }],
		};
		const denied = await service.start("fixture", {
			...base,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await raw.accessRole.update({
			where: { id: "fixture-role" },
			data: {
				grants: grants.filter(
					(grant) =>
						grant.action !== "create" || grant.resource !== "customer_pool",
				),
			},
		});
		await expect(runner.run("fixture", denied.id)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await raw.company.count({ where: { name: "Denied fixture" } })).toBe(
			0,
		);
		await raw.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants },
		});
		await runner.run("fixture", denied.id);
		expect(
			await raw.company.count({
				where: { name: "Denied fixture", poolState: "PUBLIC" },
			}),
		).toBe(1);
		const groupedInput = {
			...input,
			csv: "Name,Group,Contact,Email,Tags\nUpdate denied fixture,Changed group,,,",
		};
		const updateJob = await service.start("fixture", {
			...groupedInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await raw.accessRole.update({
			where: { id: "fixture-role" },
			data: {
				grants: grants.filter(
					(grant) =>
						grant.resource !== "customer_pool" || grant.action !== "update",
				),
			},
		});
		await expect(runner.run("fixture", updateJob.id)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(
			await raw.company.count({ where: { name: "Update denied fixture" } }),
		).toBe(0);
		expect((await service.job("fixture", updateJob.id)).rows[0]?.status).toBe(
			"PENDING",
		);
		await raw.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants },
		});
		await raw.$executeRawUnsafe(
			'ALTER TABLE "customerGroupMembership" ADD CONSTRAINT fixture_group_reject CHECK (false) NOT VALID',
		);
		await expect(runner.run("fixture", updateJob.id)).rejects.toThrow();
		expect(
			await raw.company.count({ where: { name: "Update denied fixture" } }),
		).toBe(0);
		expect(
			await raw.accessAudit.count({
				where: { action: "customer.import.public_create" },
			}),
		).toBe(2);
		await raw.$executeRawUnsafe(
			'ALTER TABLE "customerGroupMembership" DROP CONSTRAINT fixture_group_reject',
		);
		await runner.run("fixture", updateJob.id);
		expect(
			await raw.company.count({
				where: { name: "Update denied fixture", poolState: "PUBLIC" },
			}),
		).toBe(1);
		const batch = {
			target: "PUBLIC" as const,
			csv:
				"Name,Contact,Email\n" +
				Array.from(
					{ length: 26 },
					(_, index) =>
						`Batch public fixture,Contact ${index},contact${index}@publicbatch.example.test`,
				).join("\n"),
			mapping: [
				{ field: "name" as const, column: 0 },
				{ field: "contactFirstName" as const, column: 1 },
				{ field: "contactEmail" as const, column: 2 },
			],
		};
		const batchJob = await service.start("fixture", {
			...batch,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: Array.from(
				{ length: 26 },
				(_, index) => index + 2,
			),
		});
		expect((await runner.run("fixture", batchJob.id)).pending).toBe(1);
		await raw.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants: grants.filter((grant) => grant.resource !== "contact") },
		});
		await expect(runner.run("fixture", batchJob.id)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(
			await raw.contact.count({
				where: { company: { name: "Batch public fixture" } },
			}),
		).toBe(25);
		const corruptJob = await service.start("fixture", {
			...base,
			csv: "Name\nCorrupt public fixture",
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await raw.customerImportRow.updateMany({
			where: { jobId: corruptJob.id },
			data: { data: { importTarget: "PUBLIC", name: 42, tagSelections: [] } },
		});
		expect((await runner.run("fixture", corruptJob.id)).failed).toBe(1);
		expect(
			await raw.company.count({ where: { name: "Corrupt public fixture" } }),
		).toBe(0);
		await raw.accessRole.update({
			where: { id: "fixture-role" },
			data: {
				grants: grants.filter(
					(grant) =>
						grant.resource !== "customer_pool" || grant.action !== "read",
				),
			},
		});
		await expect(runner.run("fixture", batchJob.id)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(
			await raw.contact.count({
				where: { company: { name: "Batch public fixture" } },
			}),
		).toBe(25);
		await raw.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants },
		});
		await runner.run("fixture", batchJob.id);
		const batchCompany = await raw.company.findFirstOrThrow({
			where: { name: "Batch public fixture" },
		});
		expect(
			await raw.contact.count({ where: { companyId: batchCompany.id } }),
		).toBe(26);
		expect(companyEvents.filter((id) => id === batchCompany.id).length).toBe(1);
		expect(
			await raw.agentTask.count({ where: { companyId: batchCompany.id } }),
		).toBe(2);
		const batchContacts = await raw.contact.findMany({
			where: { companyId: batchCompany.id },
			select: { id: true },
		});
		expect(
			await raw.agentTask.count({
				where: {
					contactId: { in: batchContacts.map((contact) => contact.id) },
				},
			}),
		).toBe(26);
		const claimedJob = await service.start("fixture", {
			...batch,
			csv: batch.csv
				.replaceAll("Batch public fixture", "Claimed public fixture")
				.replaceAll("publicbatch", "claimedbatch"),
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: Array.from(
				{ length: 26 },
				(_, index) => index + 2,
			),
		});
		await runner.run("fixture", claimedJob.id);
		await raw.company.updateMany({
			where: { name: "Claimed public fixture" },
			data: { ownerId: "other", poolState: "PRIVATE" },
		});
		expect((await runner.run("fixture", claimedJob.id)).failed).toBe(1);
		expect(
			await raw.contact.count({
				where: { company: { name: "Claimed public fixture" } },
			}),
		).toBe(25);
	} finally {
		await raw.$disconnect();
	}
}, 60000);
