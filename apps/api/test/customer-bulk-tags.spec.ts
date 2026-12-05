import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessService } from "../src/access/access.service";
import { customerTagBulkInput } from "../src/companies/customer-tags.contracts";
import { CustomerTagsService } from "../src/companies/customer-tags.service";

function fixture(inaccessible = false, hiddenTag = false) {
	const assignments = new Set(["a:existing", "a:other-private", "b:existing"]);
	let writes = 0;
	const history: { changes: unknown }[] = [];
	const tx = {
		$queryRaw: async () => [{ available: false }],
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		company: {
			findMany: async (input: { where: { AND: unknown[] } }) => {
				expect(input.where.AND).toContainEqual({ ownerId: "actor" });
				return inaccessible ? [{ id: "a" }] : [{ id: "a" }, { id: "b" }];
			},
		},
		customerTag: {
			count: async (input: { where: { AND: unknown[] } }) => {
				expect(input.where.AND).toContainEqual({
					OR: [
						{ scope: "COMPANY", ownerId: null },
						{ scope: "PRIVATE", ownerId: "actor" },
					],
				});
				return hiddenTag ? 0 : 1;
			},
		},
		customerHistoryEvent: {
			create: async ({ data }: { data: { changes: unknown } }) => {
				history.push(data);
				return { id: String(history.length) };
			},
		},
		customerTagAssignment: {
			findMany: async (input: { where: { tag: { is: unknown } } }) => {
				expect(input.where.tag.is).toEqual({ scope: "COMPANY", ownerId: null });
				return [...assignments]
					.filter((key) => !key.endsWith(":other-private"))
					.map((key) => {
						const [companyId, name] = key.split(":");
						return { companyId, tag: { name } };
					});
			},
			createMany: async (input: {
				data: { companyId: string; tagId: string; createdById: string }[];
				skipDuplicates: boolean;
			}) => {
				writes++;
				expect(input.skipDuplicates).toBe(true);
				let count = 0;
				for (const row of input.data) {
					expect(row.createdById).toBe("actor");
					const key = `${row.companyId}:${row.tagId}`;
					if (!assignments.has(key)) {
						assignments.add(key);
						count++;
					}
				}
				return { count };
			},
			deleteMany: async (input: {
				where: {
					companyId: { in: string[] };
					tagId: { in: string[] };
					tag: unknown;
				};
			}) => {
				writes++;
				expect(input.where.tag).toEqual({
					is: {
						OR: [
							{ scope: "COMPANY", ownerId: null },
							{ scope: "PRIVATE", ownerId: "actor" },
						],
					},
				});
				let count = 0;
				for (const id of input.where.companyId.in)
					for (const tag of input.where.tagId.in)
						count += Number(assignments.delete(`${id}:${tag}`));
				return { count };
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (
			operation: (database: typeof tx) => Promise<unknown>,
		) => operation(tx),
	} as unknown as Db;
	const access = {
		requestContext: async () => null,
	} as unknown as AccessService;
	return {
		service: new CustomerTagsService(db, access),
		assignments,
		history,
		writes: () => writes,
	};
}

test("adds and removes only selected tags and keeps unrelated assignments; repeats are idempotent", async () => {
	const scenario = fixture();
	const input = {
		companyIds: ["a", "b"],
		tagIds: ["selected"],
		mode: "add" as const,
	};
	expect(
		(await scenario.service.applyBulk("actor", input)).changedAssignments,
	).toBe(2);
	expect(
		(await scenario.service.applyBulk("actor", input)).changedAssignments,
	).toBe(0);
	expect(
		(await scenario.service.applyBulk("actor", { ...input, mode: "remove" }))
			.changedAssignments,
	).toBe(2);
	expect(scenario.history).toHaveLength(4);
	expect(scenario.history[0]?.changes).toEqual([
		{
			field: "companyTags",
			before: ["existing"],
			after: ["existing", "selected"],
		},
	]);
	expect(JSON.stringify(scenario.history)).not.toContain("other-private");
	expect([...scenario.assignments].sort()).toEqual([
		"a:existing",
		"a:other-private",
		"b:existing",
	]);
});

test("rejects a mixed inaccessible selection or hidden tag before changing relationships", async () => {
	for (const scenario of [fixture(true), fixture(false, true)]) {
		await expect(
			scenario.service.applyBulk("actor", {
				companyIds: ["a", "b"],
				tagIds: ["selected"],
				mode: "remove",
			}),
		).rejects.toThrow("权限");
		expect(scenario.writes()).toBe(0);
	}
});

test("does not publish private tag changes in shared customer history", async () => {
	const scenario = fixture();
	const result = await scenario.service.applyBulk("actor", {
		companyIds: ["a", "b"],
		tagIds: ["other-private"],
		mode: "add",
	});
	expect(result.changedAssignments).toBe(1);
	expect(scenario.assignments.has("b:other-private")).toBe(true);
	expect(scenario.history).toHaveLength(0);
});

test("rejects empty, duplicate, oversized or forged bulk requests", () => {
	const base = { companyIds: ["a"], tagIds: ["t"], mode: "add" };
	for (const input of [
		{ ...base, companyIds: [] },
		{ ...base, tagIds: [] },
		{ ...base, companyIds: ["a", " a "] },
		{ ...base, tagIds: ["t", "t"] },
		{ ...base, mode: "replace" },
		{ ...base, userId: "other" },
		{ ...base, companyIds: Array.from({ length: 201 }, (_, i) => String(i)) },
	])
		expect(customerTagBulkInput.safeParse(input).success).toBe(false);
});
