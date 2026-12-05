import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("public company changes retain display snapshots and never expose contact fields or private records", async () => {
	let permitted = true;
	let publicCustomer = true;
	let reads = 0;
	let whereUsed: Record<string, unknown> | undefined;
	let changes: unknown = [
		{ field: "groups", before: ["Old snapshot"], after: ["New snapshot"] },
	];
	const date = new Date("2026-10-09T00:00:00Z");
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "Role",
					grants: permitted
						? [{ resource: "customer_pool", action: "read", scope: "all" }]
						: [],
				},
			],
		},
		company: {
			findFirst: async () => (publicCustomer ? { id: "company" } : null),
		},
		customerHistoryEvent: {
			findMany: async (args: {
				where: Record<string, unknown>;
				select: Record<string, unknown>;
			}) => {
				reads += 1;
				whereUsed = args.where;
				expect(args).toHaveProperty("where.companyId", "company");
				expect(args).toHaveProperty("where.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args).toHaveProperty("where.kind", "COMPANY_EDIT");
				expect(args).toHaveProperty("where.contactId", null);
				expect(args).toHaveProperty("skip", 20);
				expect(args).toHaveProperty("take", 20);
				expect(args).toHaveProperty("orderBy", [
					{ createdAt: "desc" },
					{ id: "desc" },
				]);
				expect(args.select).toEqual({
					id: true,
					actorName: true,
					changes: true,
					createdAt: true,
				});
				return [
					{
						id: "event",
						actorName: "Historical actor",
						changes,
						createdAt: date,
					},
				];
			},
			count: async (args: unknown) => {
				reads += 1;
				expect(args).toEqual({ where: whereUsed });
				return 21;
			},
		},
	};
	const db = {
		$transaction: async (operation: (client: typeof tx) => Promise<unknown>) =>
			operation(tx),
	} as unknown as Db;
	const router = new CustomerPoolRouter(db);
	const invoke = () =>
		router.changes({ user: { id: "actor" } } as AuthedTrpcContext, {
			companyId: "company",
			page: 2,
			pageSize: 20,
		});
	expect((await invoke()).rows).toEqual([
		{
			id: "event",
			actorName: "Historical actor",
			changes: [
				{ field: "groups", before: ["Old snapshot"], after: ["New snapshot"] },
			],
			createdAt: date.toISOString(),
		},
	]);
	changes = [{ field: "firstName", before: null, after: "Private contact" }];
	await expect(invoke()).rejects.toThrow("暂时无法读取客户编辑历史");
	const readsBefore = reads;
	permitted = false;
	await expect(invoke()).rejects.toThrow("没有读取全部公海客户的权限");
	permitted = true;
	publicCustomer = false;
	await expect(invoke()).rejects.toThrow("已移出公海");
	expect(reads).toBe(readsBefore);
});
