import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { customerGroupMoveInput } from "../src/companies/customer-groups.contracts";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";

test("bulk group move replaces only changed customers and records group name snapshots", async () => {
	let failure = false;
	let revoked = false;
	let privateCustomer = true;
	let missingTarget = false;
	let writes = 0;
	let removed: unknown;
	let added: unknown;
	const history: unknown[] = [];
	const tx = {
		$queryRaw: async () => [{ available: false }],
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({ name: "Actor snapshot", disabledAt: null }),
		},
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "Role",
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						...(revoked
							? []
							: [{ resource: "company", action: "update", scope: "all" }]),
					],
				},
			],
		},
		company: {
			findMany: async () =>
				privateCustomer ? [{ id: "a" }, { id: "b" }] : [{ id: "a" }],
		},
		customerGroupMembership: {
			findMany: async () => [
				{ companyId: "a", groupId: "old" },
				{ companyId: "b", groupId: "new" },
			],
			deleteMany: async (args: unknown) => {
				writes += 1;
				removed = args;
				return { count: 1 };
			},
			createMany: async (args: unknown) => {
				writes += 1;
				added = args;
				return { count: 1 };
			},
		},
		customerGroup: {
			findMany: async () =>
				missingTarget
					? [{ id: "old", name: "Old snapshot" }]
					: [
							{ id: "old", name: "Old snapshot" },
							{ id: "new", name: "New snapshot" },
						],
		},
		customerHistoryEvent: {
			create: async (args: unknown) => {
				history.push(args);
				if (failure) throw new Error("history unavailable");
				return { id: "event" };
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const service = new CustomerGroupsService(db, {
		requestContext: async () => null,
	} as never);
	expect(
		await service.move("actor", { companyIds: ["a", "b"], groupId: "new" }),
	).toEqual({ companyIds: ["a", "b"], groupId: "new", changed: 1 });
	expect(removed).toEqual({ where: { companyId: { in: ["a"] } } });
	expect(added).toEqual({
		data: [{ companyId: "a", groupId: "new", createdById: "actor" }],
	});
	expect(history).toHaveLength(1);
	expect(history[0]).toHaveProperty("data.changes", [
		{ field: "groups", before: ["Old snapshot"], after: ["New snapshot"] },
	]);
	await service.move("actor", { companyIds: ["a", "b"], groupId: null });
	expect(history).toHaveLength(3);
	expect(history[2]).toHaveProperty("data.changes", [
		{ field: "groups", before: ["New snapshot"], after: [] },
	]);
	failure = true;
	await expect(
		service.move("actor", { companyIds: ["a", "b"], groupId: "new" }),
	).rejects.toThrow("history unavailable");
	expect(
		customerGroupMoveInput.safeParse({ companyIds: ["a", "a"], groupId: "new" })
			.success,
	).toBe(false);
	failure = false;
	const beforeRejects = writes;
	revoked = true;
	await expect(
		service.move("actor", { companyIds: ["a", "b"], groupId: "new" }),
	).rejects.toThrow("没有执行此操作");
	revoked = false;
	privateCustomer = false;
	await expect(
		service.move("actor", { companyIds: ["a", "b"], groupId: "new" }),
	).rejects.toThrow("所选客户不存在");
	privateCustomer = true;
	missingTarget = true;
	await expect(
		service.move("actor", { companyIds: ["a", "b"], groupId: "new" }),
	).rejects.toThrow("客户分组已变化");
	expect(writes).toBe(beforeRejects);
});
