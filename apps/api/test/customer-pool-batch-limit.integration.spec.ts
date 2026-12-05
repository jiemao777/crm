import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { accessDatabase } from "../src/access/access-database";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

test("public group movement accepts 200, rejects 201 without writes and rechecks permission", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Pool boundary",
			slug: "pool-boundary",
			createdAt: new Date(),
		},
	});
	await db.user.create({
		data: {
			id: "boundary-actor",
			name: "Boundary actor",
			email: "boundary@example.test",
		},
	});
	await db.member.create({
		data: {
			id: "boundary-member",
			userId: "boundary-actor",
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	const read = { resource: "customer_pool", action: "read", scope: "all" };
	await db.accessRole.create({
		data: {
			id: "boundary-role",
			name: "Boundary role",
			grants: [
				read,
				{ resource: "customer_pool", action: "update", scope: "all" },
			],
		},
	});
	await db.accessMember.create({
		data: { userId: "boundary-actor", roleIds: ["boundary-role"] },
	});
	await db.customerGroup.create({
		data: {
			id: "boundary-group",
			name: "Boundary group",
			createdById: "boundary-actor",
		},
	});
	const ids = Array.from({ length: 201 }, (_, i) => `boundary-public-${i}`);
	await db.company.createMany({
		data: ids.map((id) => ({
			id,
			name: id,
			poolState: "PUBLIC" as const,
			poolEnteredAt: new Date(),
			poolEntryMethod: "MANUAL" as const,
		})),
	});
	const service = new CustomerGroupsService(
		accessDatabase(db),
		new AccessService(db),
	);
	await expect(
		service.move(
			"boundary-actor",
			{ companyIds: ids, groupId: "boundary-group" },
			true,
		),
	).rejects.toThrow();
	expect(await db.customerGroupMembership.count()).toBe(0);
	expect(await db.customerHistoryEvent.count()).toBe(0);
	expect(await db.accessAudit.count()).toBe(0);
	const result = await service.move(
		"boundary-actor",
		{ companyIds: ids.slice(0, 200), groupId: "boundary-group" },
		true,
	);
	expect(result.changed).toBe(200);
	expect(await db.customerGroupMembership.count()).toBe(200);
	expect(
		await db.customerGroupMembership.count({ where: { companyId: ids[200] } }),
	).toBe(0);
	expect(await db.customerHistoryEvent.count()).toBe(200);
	await db.accessRole.update({
		where: { id: "boundary-role" },
		data: { grants: [read], version: { increment: 1 } },
	});
	await expect(
		service.move(
			"boundary-actor",
			{ companyIds: ids.slice(0, 200), groupId: null },
			true,
		),
	).rejects.toThrow();
	expect(await db.customerGroupMembership.count()).toBe(200);
	expect(await db.customerHistoryEvent.count()).toBe(200);
});
