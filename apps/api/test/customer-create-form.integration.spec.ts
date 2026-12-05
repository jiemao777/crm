import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { AgentQueueService } from "../src/agent/agent-queue.service";
import type { AgentTriggerService } from "../src/agent/agent-trigger.service";
import type { AiExtractService } from "../src/agent/ai-extract.service";
import {
	companyCreateInput,
	companyListInput,
} from "../src/companies/companies.contracts";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerFieldsService } from "../src/companies/customer-fields.service";
import type { FaviconService } from "../src/companies/favicon.service";
import type { ActivityStampService } from "../src/crm/activity-stamp.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

test("saves the new customer fields, secondary source and selected tags together", async () => {
	const cleanup = await createOwnedCustomerWorkspace();
	const ownerId = randomUUID();
	const name = `Customer ${ownerId}`;
	const companies = new CompaniesService(
		db,
		{
			companyCreated: async () => {},
			contactCreated: async () => {},
		} as unknown as AgentTriggerService,
		{
			queuedCompanies: async () => new Set<string>(),
		} as unknown as AgentQueueService,
		{ backfill: async () => {} } as unknown as FaviconService,
		{} as ActivityStampService,
		{} as AiExtractService,
	);
	const end = async () => {
		await db.contact.deleteMany({ where: { ownerId } });
		await db.company.deleteMany({ where: { ownerId } });
		await db.customerTag.deleteMany({ where: { createdById: ownerId } });
		await db.customerSource.deleteMany({ where: { createdById: ownerId } });
		await db.customerStage.deleteMany({
			where: { name: "New form test stage" },
		});
		await db.accessAudit.deleteMany({ where: { actorId: ownerId } });
		await db.member.deleteMany({ where: { userId: ownerId } });
		await db.user.deleteMany({ where: { id: ownerId } });
		await cleanup();
	};
	try {
		await db.user.create({
			data: {
				id: ownerId,
				name: "Test owner",
				email: `${ownerId}@example.test`,
			},
		});
		await db.member.create({
			data: {
				id: ownerId,
				organizationId: WORKSPACE_ID,
				userId: ownerId,
				role: "owner",
				createdAt: new Date(),
			},
		});
		const stage = await db.customerStage.create({
			data: { name: "New form test stage", color: "#107acc" },
		});
		const tag = await db.customerTag.create({
			data: {
				name: "New form test tag",
				color: "#12aabb",
				scope: "COMPANY",
				createdById: ownerId,
			},
		});
		await db.customerSource.createMany({
			data: ["Test Exhibition", "Test Referral"].map((source) => ({
				name: source,
				normalizedName: source.toLowerCase(),
				targets: ["LEAD"],
				createdById: ownerId,
			})),
		});
		const fields = await new CustomerFieldsService(db).createOptions(ownerId);
		const customFields = Object.fromEntries(
			fields.map((field) => [
				field.id,
				field.name === "产品范围" ? "Kitchen appliances" : "2026/11/18",
			]),
		);
		const input = companyCreateInput.parse({
			name,
			ownerId,
			country: "加拿大",
			customerNumber: "FORM-12345",
			customerStageId: stage.id,
			leadSource: "test exhibition",
			additionalLeadSources: ["Test Referral"],
			tagIds: [tag.id],
			customFields,
			contacts: [
				{
					firstName: "Ada",
					nickname: "Ada",
					email: `buyer-${ownerId}@example.test`,
					title: "Buyer",
					seniority: "Manager",
					birthday: "2000-11-18",
					gender: "女",
					notes: "Prefers email",
				},
			],
		});
		await expect(
			companies.create({ ...input, tagIds: ["missing"] }, ownerId),
		).rejects.toThrow("标签");
		expect(await db.company.count({ where: { name } })).toBe(0);
		const created = await companies.create(input, ownerId);
		const row = await db.company.findUniqueOrThrow({
			where: { id: created.id },
			include: { primaryContact: true, customerTags: true },
		});
		expect(row).toMatchObject({
			countryCode: "CA",
			customerNumber: "FORM-12345",
			customerStageId: stage.id,
			leadSource: "Test Exhibition",
			additionalLeadSources: ["Test Referral"],
			customFields,
			primaryContact: {
				title: "Buyer",
				seniority: "Manager",
				birthday: new Date("2000-11-18"),
				gender: "女",
				notes: "Prefers email",
			},
		});
		expect(row.customerTags.map(({ tagId }) => tagId)).toEqual([tag.id]);
		const filtered = await companies.list(
			companyListInput.parse({ leadSource: "Test Referral" }),
			ownerId,
		);
		expect(filtered.rows.map(({ id }) => id)).toContain(created.id);
		await companies.update(
			created.id,
			{ leadSource: "Test Referral", additionalLeadSources: [] },
			ownerId,
		);
		expect(
			await db.company.findUniqueOrThrow({ where: { id: created.id } }),
		).toMatchObject({
			leadSource: "Test Referral",
			additionalLeadSources: [],
		});
	} finally {
		await end();
	}
});
