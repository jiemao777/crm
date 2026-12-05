import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import { requireCustomerClaimPermission } from "../src/companies/customer-pool-action-access";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

test("an explicit pool all-read role works while policy is off and revocation still denies access", async () => {
	const id = `pool-read-${randomUUID()}`;
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Pool read fixture",
			slug: "pool-read-fixture",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		update: { enabled: false },
		create: { id: WORKSPACE_ID, enabled: false },
	});
	await db.user.create({
		data: { id, name: "Pool reader", email: `${id}@example.test` },
	});
	await db.member.create({
		data: {
			id,
			userId: id,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessRole.create({
		data: {
			id,
			name: "Only pool reading",
			grants: [{ resource: "customer_pool", action: "read", scope: "all" }],
		},
	});
	await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
	const router = new CustomerPoolRouter(db);
	const context = { user: { id } } as Parameters<
		CustomerPoolRouter["filterOptions"]
	>[0];
	await expect(router.filterOptions(context)).resolves.toEqual({
		stages: [],
		countries: [],
	});
	const permission = await new AccessService(db).effective(id);
	expect(permission.enabled).toBe(false);
	expect(permission.grants).toEqual([
		{ resource: "customer_pool", action: "read", scope: "all" },
	]);
	await expect(requireCustomerClaimPermission(db, id)).rejects.toMatchObject({
		status: 403,
	});
	await db.accessMember.update({
		where: { userId: id },
		data: { roleIds: [], version: { increment: 1 } },
	});
	await expect(router.filterOptions(context)).rejects.toMatchObject({
		status: 403,
	});
});
