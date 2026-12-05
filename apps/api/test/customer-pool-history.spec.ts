import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("public transition history scopes rows and count to the current public customer and hides internal identifiers", async () => {
	let permitted = true;
	let visible = true;
	let eventReads = 0;
	let userReads = 0;
	let empty = false;
	let whereUsed: Record<string, unknown> | undefined;
	const date = new Date("2026-10-09T00:00:00Z");
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({ disabledAt: null }),
			findMany: async (args: unknown) => {
				userReads += 1;
				expect(args).toEqual({
					where: { id: { in: ["actor", "former"] } },
					select: { id: true, name: true },
				});
				return [{ id: "actor", name: "Actor" }];
			},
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
					grants: permitted
						? [{ resource: "customer_pool", action: "read", scope: "all" }]
						: [],
				},
			],
		},
		company: {
			findFirst: async (args: unknown) => {
				expect(args).toEqual({
					where: { id: "company", poolState: "PUBLIC" },
					select: { id: true },
				});
				return visible ? { id: "company" } : null;
			},
		},
		customerPoolEvent: {
			findMany: async (args: {
				where: Record<string, unknown>;
				select: Record<string, unknown>;
			}) => {
				eventReads += 1;
				whereUsed = args.where;
				expect(args).toHaveProperty("where.companyId", "company");
				expect(args).toHaveProperty("where.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args).toHaveProperty("where.kind", "AUTO_RELEASE");
				expect(args).toHaveProperty("orderBy", [
					{ createdAt: "desc" },
					{ id: "desc" },
				]);
				expect(args).toHaveProperty("skip", 20);
				expect(args).toHaveProperty("take", 20);
				for (const field of [
					"requestId",
					"requestHash",
					"settingsVersion",
					"ruleId",
				])
					expect(args.select).not.toHaveProperty(field);
				return empty
					? []
					: [
							{
								id: "event",
								kind: "AUTO_RELEASE",
								createdAt: date,
								reasonName: "Historical reason",
								actorId: "actor",
								previousOwnerId: "former",
								nextOwnerId: null,
							},
						];
			},
			count: async (args: unknown) => {
				eventReads += 1;
				expect(args).toEqual({ where: whereUsed });
				return empty ? 0 : 21;
			},
		},
	};
	const db = {
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const router = new CustomerPoolRouter(db);
	const ctx = { user: { id: "actor" } } as AuthedTrpcContext;
	const invoke = () =>
		router.history(ctx, {
			companyId: "company",
			kind: "AUTO_RELEASE",
			page: 2,
			pageSize: 20,
		});
	const result = await invoke();
	expect(result.rows).toEqual([
		{
			id: "event",
			kind: "AUTO_RELEASE",
			createdAt: date.toISOString(),
			reason: "Historical reason",
			actorName: "Actor",
			previousOwnerName: null,
			nextOwnerName: null,
		},
	]);
	expect(result.total).toBe(21);
	empty = true;
	expect((await invoke()).rows).toEqual([]);
	expect(userReads).toBe(1);
	permitted = false;
	await expect(invoke()).rejects.toThrow("没有读取全部公海客户的权限");
	permitted = true;
	visible = false;
	await expect(invoke()).rejects.toThrow("已移出公海");
	expect(eventReads).toBe(4);
});
