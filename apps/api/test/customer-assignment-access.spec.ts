import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessService } from "../src/access/access.service";
import { requireCustomerAssignmentAccess } from "../src/companies/customer-assignment-access";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";
import { CustomerTagsService } from "../src/companies/customer-tags.service";

function fixture(
	options: { disabled?: boolean; revoked?: boolean; moved?: boolean } = {},
) {
	let assignmentReads = 0;
	let observedWhere: unknown;
	const tx = {
		$queryRaw: async () => [{ available: false }],
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({
				disabledAt: options.disabled ? new Date() : null,
			}),
		},
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
		},
		accessRole: {
			findMany: async () => [
				{
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						...(options.revoked
							? []
							: [{ resource: "company", action: "update", scope: "own" }]),
					],
				},
			],
		},
		company: {
			findUnique: async () => ({ id: "customer", ownerId: "actor" }),
			findFirst: async (input: unknown) => {
				observedWhere = input;
				return options.moved ? null : { id: "customer" };
			},
		},
		customerGroupMembership: {
			findMany: async () => {
				assignmentReads++;
				return [];
			},
		},
		customerTagAssignment: {
			findMany: async () => {
				assignmentReads++;
				return [];
			},
		},
	};
	const db = {
		...tx,
		user: { findUnique: async () => ({ disabledAt: null }) },
		$transaction: async (
			operation: (database: typeof tx) => Promise<unknown>,
		) => operation(tx),
	} as unknown as Db;
	const access = {
		requestContext: async () => null,
	} as unknown as AccessService;
	return {
		db,
		tx: tx as unknown as Db,
		access,
		assignmentReads: () => assignmentReads,
		observedWhere: () => observedWhere,
	};
}

test("checks current read and update record scopes together", async () => {
	const scenario = fixture();
	await requireCustomerAssignmentAccess(scenario.tx, "actor", "customer");
	expect(scenario.observedWhere()).toEqual({
		where: {
			id: "customer",
			AND: [
				{ poolState: "PRIVATE" },
				{
					AND: [
						{ poolState: "PRIVATE" },
						{
							OR: [
								{ ownerId: { in: ["actor"] } },
								{ followingMembers: { some: { userId: { in: ["actor"] } } } },
								{ id: { in: [] } },
							],
						},
					],
				},
			],
		},
		select: { id: true },
	});
});

test("both assignment paths reject suspension, revocation and records outside the fresh range before accessing assignments", async () => {
	for (const options of [
		{ disabled: true },
		{ revoked: true },
		{ moved: true },
	]) {
		const scenario = fixture(options);
		const groups = new CustomerGroupsService(scenario.db, scenario.access);
		const tags = new CustomerTagsService(scenario.db, scenario.access);
		await expect(
			groups.assign("actor", {
				companyId: "customer",
				groupIds: [],
				expectedGroupIds: [],
			}),
		).rejects.toThrow();
		await expect(
			tags.assign("actor", {
				companyId: "customer",
				tagIds: [],
				expectedTagIds: [],
			}),
		).rejects.toThrow();
		expect(scenario.assignmentReads()).toBe(0);
	}
});
