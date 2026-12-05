import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { currentAccess, withAccess } from "../src/access/access-context";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("public follow-ups independently authorize each page and limit related records to the same public customer", async () => {
	let poolRead = true;
	let followupRead = true;
	let publicCustomer = true;
	let recordReads = 0;
	let expectedKind: unknown = { in: ["NOTE", "CALL", "MEETING"] };
	let selectedWhere: Record<string, unknown> | undefined;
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
					grants: [
						...(poolRead
							? [{ resource: "customer_pool", action: "read", scope: "all" }]
							: []),
						...(followupRead
							? [{ resource: "followup", action: "read", scope: "all" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async (args: unknown) => {
				expect(args).toEqual({
					where: { id: "company", poolState: "PUBLIC" },
					select: { id: true },
				});
				return publicCustomer ? { id: "company" } : null;
			},
		},
		activity: {
			findMany: async (args: {
				where: Record<string, unknown>;
				select: unknown;
			}) => {
				recordReads += 1;
				selectedWhere = args.where;
				expect(args).toHaveProperty("where.companyId", "company");
				expect(args).toHaveProperty("where.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args).toHaveProperty("where.emailThreadId", null);
				expect(args).toHaveProperty("where.type", expectedKind);
				expect(args).toHaveProperty(
					"where.AND.0.OR.1.contact.is.OR.1.company.is",
					{ id: "company", poolState: "PUBLIC" },
				);
				expect(args).toHaveProperty("where.AND.1.OR.1.deal.is.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args).toHaveProperty("orderBy", [
					{ createdAt: "desc" },
					{ id: "desc" },
				]);
				expect(args).toHaveProperty("skip", 20);
				expect(args).toHaveProperty("take", 20);
				expect(args.select).not.toHaveProperty("meta");
				expect(args.select).not.toHaveProperty("emailThread");
				expect(currentAccess()?.scopes.Activity).toEqual(args.where);
				return [
					{
						id: "note",
						type: "NOTE",
						subject: "Note",
						body: "Text",
						createdAt: date,
						occurredAt: date,
						createdBy: { id: "actor", name: "Actor" },
					},
				];
			},
			count: async (args: unknown) => {
				recordReads += 1;
				expect(args).toEqual({ where: selectedWhere });
				return 21;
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
	const invoke = (kind: "all" | "NOTE" = "all") =>
		withAccess(
			{ userId: "actor", grants: [], scopes: { Activity: { id: { in: [] } } } },
			() =>
				router.followups(ctx, {
					companyId: "company",
					page: 2,
					pageSize: 20,
					kind,
				}),
		);
	const result = await invoke();
	expect(result.total).toBe(21);
	expect(result.rows[0]?.createdAt).toBe(date.toISOString());
	expectedKind = "NOTE";
	await invoke("NOTE");
	expect(recordReads).toBe(4);
	followupRead = false;
	await expect(invoke()).rejects.toThrow("没有读取公海跟进记录的权限");
	followupRead = true;
	poolRead = false;
	await expect(invoke()).rejects.toThrow("没有读取全部公海客户的权限");
	poolRead = true;
	publicCustomer = false;
	await expect(invoke()).rejects.toThrow("已移出公海");
	expect(recordReads).toBe(4);
});
