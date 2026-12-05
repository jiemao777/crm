import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { requireOwnedMailDatabase } from "./owned-mail-database";

export async function createOwnedCustomerWorkspace() {
	requireOwnedMailDatabase();
	const original = await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	});
	const policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!original) {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Isolated customer fixture",
				slug: `customer-fixture-${randomUUID()}`,
				createdAt: new Date(),
			},
		});
	}
	if (!policy)
		await db.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: false },
		});
	return async () => {
		if (!policy) await db.accessPolicy.delete({ where: { id: WORKSPACE_ID } });
		if (!original) {
			if (await db.member.count({ where: { organizationId: WORKSPACE_ID } }))
				throw new Error("Owned customer workspace members were not cleaned");
			await db.organization.delete({ where: { id: WORKSPACE_ID } });
		}
	};
}
