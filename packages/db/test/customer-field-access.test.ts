import { describe, expect, test } from "bun:test";
import type { Db } from "../src/client";
import {
	FIELD_ACTIONS,
	type FieldRules,
	mergeFieldRoles,
} from "../src/customer-field-access";
import {
	fieldGuardedQuery,
	maskFieldResult,
	prepareFieldSelection,
	readableFieldSearch,
} from "../src/customer-field-database";

const rules = (): FieldRules => ({
	company: {
		name: [...FIELD_ACTIONS],
		email: [],
		phone: ["read"],
		website: [],
		"contact.email": [],
		custom_a: ["read"],
	},
	customer_pool: {
		name: [...FIELD_ACTIONS],
		email: [...FIELD_ACTIONS],
		phone: [...FIELD_ACTIONS],
		website: [...FIELD_ACTIONS],
		"contact.email": [...FIELD_ACTIONS],
		custom_a: [],
	},
});
const deny = (message: string) => new Error(message);

describe("customer role field boundaries", () => {
	test("aggregation and JSON predicates cannot infer denied fields", async () => {
		const db = {} as Db;
		let aggregateReads = 0;
		for (const [operation, args, expected] of [
			["aggregate", { _min: { email: true } }, { _min: { email: null } }],
			["groupBy", { by: ["email"], _count: true }, []],
			["count", { select: { email: true } }, { email: 0 }],
		] as const) {
			expect(
				await fieldGuardedQuery(
					db,
					"Company",
					operation,
					args,
					rules(),
					deny,
					async () => {
						aggregateReads++;
						return {};
					},
				),
			).toEqual(expected);
		}
		expect(aggregateReads).toBe(0);
		await expect(
			fieldGuardedQuery(
				db,
				"Company",
				"findMany",
				{ where: { customFields: { path: ["hidden"], equals: "secret" } } },
				rules(),
				deny,
				async () => [],
			),
		).rejects.toThrow("受限");
		expect(
			readableFieldSearch(
				"Contact",
				[{ firstName: { contains: "A" } }, { email: { contains: "A" } }],
				rules(),
				"company",
			),
		).toEqual([{ firstName: { contains: "A" } }]);

		let read = false;
		await fieldGuardedQuery(
			db,
			"Company",
			"findMany",
			{ where: { customFields: { path: ["a"], equals: "ok" } } },
			rules(),
			deny,
			async () => {
				read = true;
				return [];
			},
			"company",
		);
		expect(read).toBe(true);
	});
	test("changing pool state or contact association cannot bypass the original field boundary", async () => {
		const db = {
			company: {
				findMany: async () => [{ id: "p", poolState: "PRIVATE", email: "old" }],
				findUnique: async () => ({ poolState: "PRIVATE" }),
			},
			contact: {
				findMany: async () => [{ id: "c", companyId: "p", email: "secret" }],
			},
		} as unknown as Db;
		await expect(
			fieldGuardedQuery(
				db,
				"Company",
				"update",
				{ where: { id: "p" }, data: { poolState: "PUBLIC", email: "new" } },
				rules(),
				deny,
				async () => ({}),
			),
		).rejects.toThrow("没有修改");
		await expect(
			fieldGuardedQuery(
				db,
				"Contact",
				"update",
				{ where: { id: "c" }, data: { companyId: "public" } },
				rules(),
				deny,
				async () => ({}),
			),
		).rejects.toThrow("客户归属");
	});
	test("visible custom edits preserve hidden stored values without mutating the request", async () => {
		const policy = rules();
		policy.company.custom_a = ["read", "update"];
		const db = {
			company: {
				findMany: async () => [
					{
						id: "p",
						poolState: "PRIVATE",
						customFields: { a: "before", hidden: "secret" },
					},
				],
			},
		} as unknown as Db;
		const data = { customFields: { a: "after" } };
		let written: unknown;
		await fieldGuardedQuery(
			db,
			"Company",
			"update",
			{ where: { id: "p" }, data },
			policy,
			deny,
			async (args) => {
				written = args.data;
				return {};
			},
		);
		expect(written).toEqual({ customFields: { a: "after", hidden: "secret" } });
		expect(data).toEqual({ customFields: { a: "after" } });
		await expect(
			fieldGuardedQuery(
				db,
				"Company",
				"update",
				{ where: { id: "p" }, data: { customFields: null } },
				policy,
				deny,
				async () => ({}),
			),
		).rejects.toThrow("不能清除");
	});
	test("multi-record custom replacement cannot copy hidden data between customers", async () => {
		const db = {
			company: {
				findMany: async () => [
					{ id: "a", poolState: "PRIVATE", customFields: { hidden: "A" } },
					{ id: "b", poolState: "PRIVATE", customFields: { hidden: "B" } },
				],
			},
		} as unknown as Db;
		await expect(
			fieldGuardedQuery(
				db,
				"Company",
				"updateMany",
				{ data: { customFields: {} } },
				rules(),
				deny,
				async () => ({}),
			),
		).rejects.toThrow("逐条更新");
	});
	test("group and tag associations follow field write permissions and mask reads", async () => {
		const db = {
			company: { findUnique: async () => ({ poolState: "PRIVATE" }) },
		} as unknown as Db;
		const p = rules();
		p.company.customerGroups = [];
		p.customer_pool.customerGroups = [];
		p.company.customerTags = ["read", "create"];
		let writes = 0;
		await expect(
			fieldGuardedQuery(
				db,
				"CustomerTagAssignment",
				"create",
				{ data: { companyId: "p", tagId: "t" } },
				p,
				deny,
				async () => {
					writes++;
					return {};
				},
			),
		).rejects.toThrow("字段关联");
		await fieldGuardedQuery(
			db,
			"CustomerTagAssignment",
			"create",
			{ data: { companyId: "p", tagId: "t" } },
			p,
			deny,
			async () => {
				writes++;
				return {};
			},
			"company",
			"create",
		);
		expect(writes).toBe(1);
		expect(
			maskFieldResult(
				"Company",
				{ poolState: "PRIVATE", customerGroups: [{ id: "secret" }] },
				{},
				p,
			),
		).toEqual({ poolState: "PRIVATE", customerGroups: [] });
	});
	test("legacy unconfigured role overrides restrictions through union", () => {
		expect(mergeFieldRoles(["email"], [rules(), null]).company.email).toEqual([
			...FIELD_ACTIONS,
		]);
		expect(
			mergeFieldRoles(["email"], [rules(), rules()]).company.email,
		).toEqual([]);
	});
	test("mixed public/private rows use actual pool state and remove injected metadata", () => {
		const result = maskFieldResult(
			"Company",
			[
				{ id: "p", poolState: "PRIVATE", email: "secret" },
				{ id: "u", poolState: "PUBLIC", email: "public" },
			],
			{ select: { email: true } },
			rules(),
		);
		expect(result).toEqual([{ email: null }, { email: "public" }]);
	});
	test("nested contacts and company aliases are redacted before service mapping", () => {
		const original = { include: { contacts: true } };
		expect(prepareFieldSelection("Company", original)).toEqual({
			include: {
				contacts: { include: { company: { select: { poolState: true } } } },
			},
		});
		expect(
			maskFieldResult(
				"Company",
				{
					id: "p",
					poolState: "PRIVATE",
					domain: "secret.test",
					contacts: [{ firstName: "A", email: "secret" }],
				},
				original,
				rules(),
			),
		).toEqual({
			id: "p",
			poolState: "PRIVATE",
			domain: null,
			contacts: [{ firstName: "A", email: null }],
		});
	});
	test("custom values only expose allowed definition IDs", () => {
		expect(
			maskFieldResult(
				"Company",
				{ poolState: "PRIVATE", customFields: { a: "ok", b: "secret" } },
				{},
				rules(),
			),
		).toEqual({ poolState: "PRIVATE", customFields: { a: "ok" } });
	});
	test("forged updates and updateMany reject before executing writes", async () => {
		let writes = 0;
		const db = {
			company: {
				findMany: async () => [{ id: "p", poolState: "PRIVATE", email: "old" }],
			},
		} as unknown as Db;
		for (const operation of ["update", "updateMany"])
			await expect(
				fieldGuardedQuery(
					db,
					"Company",
					operation,
					{ where: { id: "p" }, data: { email: "new" } },
					rules(),
					deny,
					async () => {
						writes++;
						return {};
					},
				),
			).rejects.toThrow("没有修改");
		expect(writes).toBe(0);
	});
	test("unchanged hidden values do not prevent unrelated permitted edits", async () => {
		const db = {
			company: {
				findMany: async () => [
					{ id: "p", poolState: "PRIVATE", email: "old", phone: "1" },
				],
			},
		} as unknown as Db;
		const p = rules();
		p.company.phone.push("update");
		let writes = 0;
		await fieldGuardedQuery(
			db,
			"Company",
			"update",
			{ where: { id: "p" }, data: { email: "old", phone: "2" } },
			p,
			deny,
			async () => {
				writes++;
				return { id: "p", poolState: "PRIVATE", email: "old", phone: "2" };
			},
		);
		expect(writes).toBe(1);
	});
	test("hidden search predicates and nested updates fail closed", async () => {
		const db = {} as Db;
		await expect(
			fieldGuardedQuery(
				db,
				"Company",
				"findMany",
				{ where: { OR: [{ email: { contains: "secret" } }] } },
				rules(),
				deny,
				async () => [],
			),
		).rejects.toThrow("筛选");
		const updateDb = {
			company: { findMany: async () => [{ id: "p", poolState: "PRIVATE" }] },
		} as unknown as Db;
		await expect(
			fieldGuardedQuery(
				updateDb,
				"Company",
				"update",
				{
					where: { id: "p" },
					data: { contacts: { update: { id: "c", email: "bad" } } },
				},
				rules(),
				deny,
				async () => [],
			),
		).rejects.toThrow("嵌套");
	});
	test("create checks nested contact fields and allows omitted restricted values", async () => {
		const db = {} as Db;
		await expect(
			fieldGuardedQuery(
				db,
				"Company",
				"create",
				{
					data: {
						poolState: "PRIVATE",
						name: "A",
						contacts: { create: { firstName: "C", email: "bad" } },
					},
				},
				rules(),
				deny,
				async () => ({}),
			),
		).rejects.toThrow("没有修改");
		let written = false;
		await fieldGuardedQuery(
			db,
			"Company",
			"create",
			{ data: { poolState: "PRIVATE", name: "A", email: null } },
			rules(),
			deny,
			async () => {
				written = true;
				return { name: "A", poolState: "PRIVATE", email: null };
			},
		);
		expect(written).toBe(true);
	});
});
