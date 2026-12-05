import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { customerDuplicateRejection } from "@crm/db/customer-duplicate-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { z } from "zod";
import { AgentQueueService } from "../src/agent/agent-queue.service";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { AiExtractService } from "../src/agent/ai-extract.service";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerDuplicateSettingsService } from "../src/companies/customer-duplicate-settings.service";
import { FaviconService } from "../src/companies/favicon.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { DATABASE } from "../src/database/database.constants";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

async function rejection(operation: Promise<unknown>) {
	try {
		await operation;
	} catch (error) {
		if (!(error instanceof ConflictException)) throw error;
		return z
			.object({ duplicate: customerDuplicateRejection })
			.parse(error.getResponse()).duplicate;
	}
	throw new Error("Expected duplicate rejection");
}

test("the saved customer matrix controls registration and preserves the lead policy", async () => {
	const cleanWorkspace = await createOwnedCustomerWorkspace();
	const ownerId = randomUUID();
	const name = `Customer ${ownerId}`;
	const host = `${ownerId}.example.test`;
	const module = await Test.createTestingModule({
		providers: [
			CompaniesService,
			CustomerDuplicateSettingsService,
			{ provide: DATABASE, useValue: db },
			{
				provide: AgentTriggerService,
				useValue: {
					companyCreated: async () => {},
					contactCreated: async () => {},
				},
			},
			{ provide: FaviconService, useValue: { backfill: async () => {} } },
			...[AgentQueueService, AiExtractService, ActivityStampService].map(
				(provide) => ({ provide, useValue: {} }),
			),
		],
	}).compile();
	try {
		await db.user.create({
			data: { id: ownerId, name: "Test owner", email: `owner@${host}` },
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
		const settings = module.get(CustomerDuplicateSettingsService);
		const companies = module.get(CompaniesService);
		const policies = await settings.read(ownerId);
		const customer = policies.find((policy) => policy.scenario === "CUSTOMER");
		if (!customer || customer.version !== 0)
			throw new Error("An unconfigured test customer policy is required");
		await db.company.create({
			data: { name, email: `sales@${host}`, customerType: "CUSTOMER", ownerId },
		});
		const warnPolicy = await settings.save(ownerId, {
			...customer,
			rules: { ...customer.rules, name: "WARN", email: "BLOCK" },
			emailMode: "FULL",
		});
		const newCustomer = { name, customerType: "CUSTOMER", ownerId } as const;
		const warning = await rejection(companies.create(newCustomer, ownerId));
		expect(warning.status).toBe("CONFIRMATION_REQUIRED");
		expect(warning.warnings).toEqual(["name"]);
		if (!warning.confirmation)
			throw new Error("Confirmation is required for a warning");
		expect(await db.company.count({ where: { ownerId } })).toBe(1);
		await companies.create(
			{ ...newCustomer, duplicateConfirmation: warning.confirmation },
			ownerId,
		);
		expect(await db.company.count({ where: { ownerId } })).toBe(2);

		if (warnPolicy.scenario !== "CUSTOMER")
			throw new Error("Wrong policy returned");
		const blocking = await settings.save(ownerId, {
			...warnPolicy,
			rules: { ...warnPolicy.rules, name: "BLOCK" },
		});
		const blocked = await rejection(companies.create(newCustomer, ownerId));
		expect(blocked.status).toBe("BLOCKED");
		expect(blocked.blocked).toEqual(["name"]);
		expect(await db.company.count({ where: { ownerId } })).toBe(2);

		if (blocking.scenario !== "CUSTOMER")
			throw new Error("Wrong policy returned");
		const ignored = await settings.save(ownerId, {
			...blocking,
			rules: { ...blocking.rules, name: "IGNORE" },
		});
		await companies.create(
			{
				...newCustomer,
				contact: { firstName: "Buyer", email: `buyer@${host}` },
			},
			ownerId,
		);
		expect(await db.company.count({ where: { ownerId } })).toBe(3);
		await settings.save(ownerId, { ...ignored, emailMode: "SUFFIX" });
		const sameDomain = await rejection(
			companies.create(
				{
					...newCustomer,
					contact: { firstName: "Other", email: `other@${host}` },
				},
				ownerId,
			),
		);
		expect(sameDomain.blocked).toEqual(["email"]);
		expect(await db.company.count({ where: { ownerId } })).toBe(3);
		expect(
			(await settings.read(ownerId)).find((item) => item.scenario === "LEAD"),
		).toEqual(policies.find((item) => item.scenario === "LEAD"));
	} finally {
		await db.customerDuplicateSettings.deleteMany({
			where: { updatedById: ownerId },
		});
		await db.accessAudit.deleteMany({ where: { actorId: ownerId } });
		await db.contact.deleteMany({ where: { ownerId } });
		await db.company.deleteMany({ where: { ownerId } });
		await db.member.deleteMany({ where: { userId: ownerId } });
		await db.user.deleteMany({ where: { id: ownerId } });
		await cleanWorkspace();
		await module.close();
	}
});
