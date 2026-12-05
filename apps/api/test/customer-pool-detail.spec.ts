import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("public detail checks current membership, account status and its dedicated grant before any profile read", async () => {
	let member = true;
	let disabled = false;
	let allowed = false;
	let profileReads = 0;
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		member: { findUnique: async () => (member ? { role: "member" } : null) },
		user: {
			findUnique: async () => ({ disabledAt: disabled ? new Date() : null }),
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
						...(allowed
							? [{ resource: "customer_pool", action: "read", scope: "all" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async () => {
				profileReads += 1;
				return null;
			},
		},
	};
	const db = {
		$transaction: async (operation: (client: typeof tx) => Promise<unknown>) =>
			operation(tx),
	} as unknown as Db;
	const router = new CustomerPoolRouter(db);
	const ctx = { user: { id: "actor" } } as AuthedTrpcContext;
	await expect(router.byId(ctx, { companyId: "company" })).rejects.toThrow(
		"没有读取全部公海客户的权限",
	);
	expect(profileReads).toBe(0);
	allowed = true;
	await expect(router.byId(ctx, { companyId: "company" })).rejects.toThrow(
		"已移出公海",
	);
	expect(profileReads).toBe(1);
	allowed = false;
	await expect(router.byId(ctx, { companyId: "company" })).rejects.toThrow(
		"没有读取全部公海客户的权限",
	);
	disabled = true;
	allowed = true;
	await expect(router.byId(ctx, { companyId: "company" })).rejects.toThrow(
		"已停用",
	);
	disabled = false;
	member = false;
	await expect(router.byId(ctx, { companyId: "company" })).rejects.toThrow();
	expect(profileReads).toBe(1);
});

test("public detail selects its explicit profile and hides raw user and relation fields", async () => {
	let visible = true;
	const date = new Date("2026-10-09T00:00:00Z");
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		member: { findUnique: async () => ({ role: "admin" }) },
		user: {
			findUnique: async () => ({
				id: "previous",
				name: "Previous",
				disabledAt: null,
			}),
		},
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		activity: { groupBy: async () => [], findFirst: async () => null },
		emailMessage: { groupBy: async () => [] },
		company: {
			findFirst: async (args: { where: unknown; select: unknown }) => {
				expect(args.where).toEqual({ id: "company", poolState: "PUBLIC" });
				expect(args.select).not.toHaveProperty("contacts");
				expect(args.select).not.toHaveProperty("deals");
				expect(args.select).not.toHaveProperty("emailThreads");
				expect(args.select).toHaveProperty("customerTags.where.tag.is.OR.1", {
					scope: "PRIVATE",
					ownerId: "actor",
				});
				return visible
					? {
							id: "company",
							name: "Public",
							poolVersion: 3,
							poolEnteredAt: date,
							poolPreviousOwnerId: "previous",
							createdAt: date,
							updatedAt: date,
							customerTags: [{ tag: { id: "tag", name: "Tag" } }],
							customerGroups: [{ group: { id: "group", name: "Group" } }],
							customerFollows: [{ userId: "actor" }],
						}
					: null;
			},
		},
		customerPoolEvent: {
			count: async (args: unknown) => {
				expect(args).toHaveProperty("where.company.is.poolState", "PUBLIC");
				return 2;
			},
			findFirst: async (args: { where: { kind: unknown } }) =>
				args.where.kind === "CLAIM"
					? { createdAt: date }
					: { reasonName: "Reason snapshot" },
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
	const result = await router.byId(ctx, { companyId: "company" });
	expect(result.recordedReleaseCount).toBe(2);
	expect(result.releaseReason).toBe("Reason snapshot");
	expect(result.followed).toBe(true);
	expect(result.lastClaimAt).toBe(date.toISOString());
	for (const field of [
		"customerTags",
		"customerGroups",
		"customerFollows",
		"poolPreviousOwnerId",
	])
		expect(result).not.toHaveProperty(field);
	visible = false;
	await expect(router.byId(ctx, { companyId: "company" })).rejects.toThrow(
		"已移出公海",
	);
});
