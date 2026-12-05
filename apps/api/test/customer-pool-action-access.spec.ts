import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import {
	requireCustomerClaimAccess,
	requireCustomerReleaseAccess,
} from "../src/companies/customer-pool-action-access";
import { CustomerPoolTransitionsService } from "../src/companies/customer-pool-transitions.service";

function fixture(
	options: {
		disabled?: boolean;
		revoked?: boolean;
		policyOff?: boolean;
		admin?: boolean;
		outside?: boolean;
		claim?: boolean;
		poolRead?: boolean;
		missingSettings?: boolean;
	} = {},
) {
	const queries: unknown[] = [];
	const configReads: unknown[] = [];
	const tx = {
		customerPoolSettings: {
			findUnique: async (input: unknown) => {
				configReads.push(input);
				return options.missingSettings
					? null
					: {
							version: 2,
							timezone: "Asia/Shanghai",
							cooldownEnabled: true,
							cooldownDays: 7,
							showHistoricalDealsAfterClaim: false,
						};
			},
		},
		customerPoolClaimLimit: {
			findUnique: async (input: unknown) => {
				configReads.push(input);
				return { quantity: 3, period: "DAY", version: 1 };
			},
		},
		member: {
			findUnique: async () => ({ role: options.admin ? "admin" : "member" }),
		},
		user: {
			findUnique: async () => ({
				disabledAt: options.disabled ? new Date() : null,
			}),
		},
		accessPolicy: { findUnique: async () => ({ enabled: !options.policyOff }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["role"],
				teamIds: [],
				managedTeamIds: [],
			}),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "角色",
					grants: [
						...(options.poolRead
							? [{ resource: "customer_pool", action: "read", scope: "all" }]
							: []),
						...(options.claim
							? [{ resource: "customer_pool", action: "claim", scope: "all" }]
							: []),
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "company", action: "update", scope: "all" },
						{ resource: "company", action: "assign", scope: "all" },
						...(options.revoked
							? []
							: [{ resource: "company", action: "release", scope: "own" }]),
					],
				},
			],
		},
		company: {
			findFirst: async (input: unknown) => {
				queries.push(input);
				return options.outside
					? null
					: { id: "customer", ownerId: "actor", poolVersion: 3 };
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (callback: (value: typeof tx) => Promise<unknown>) =>
			callback(tx),
	} as unknown as Db;
	return { db, queries, configReads };
}

test("release authorization intersects fresh read and independent release scopes for private customers", async () => {
	const scenario = fixture();
	expect(
		await requireCustomerReleaseAccess(scenario.db, "actor", "customer"),
	).toEqual({ id: "customer", ownerId: "actor", poolVersion: 3 });
	expect(scenario.queries).toEqual([
		{
			where: {
				id: "customer",
				poolState: "PRIVATE",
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
			select: { id: true, ownerId: true, poolVersion: true },
		},
	]);
});

test("claim checks both pool read and claim independently before inspecting records", async () => {
	for (const options of [
		{},
		{ poolRead: true },
		{ claim: true },
		{ poolRead: true, claim: true, disabled: true },
		{ policyOff: true, poolRead: true, claim: true },
	]) {
		const scenario = fixture(options);
		await expect(
			requireCustomerClaimAccess(scenario.db, "actor", "customer"),
		).rejects.toThrow();
		expect(scenario.queries).toHaveLength(0);
	}
	const permitted = fixture({ poolRead: true, claim: true });
	await requireCustomerClaimAccess(permitted.db, "actor", "customer");
	expect(permitted.queries).toEqual([
		{
			where: { id: "customer", poolState: "PUBLIC", ownerId: null },
			select: {
				id: true,
				poolVersion: true,
				poolEnteredAt: true,
				poolPreviousOwnerId: true,
			},
		},
	]);
	const gone = fixture({ poolRead: true, claim: true, outside: true });
	await expect(
		requireCustomerClaimAccess(gone.db, "actor", "customer"),
	).rejects.toThrow("不能领取");
	const legacyAdmin = fixture({ policyOff: true, admin: true });
	await requireCustomerClaimAccess(legacyAdmin.db, "actor", "customer");
	expect(legacyAdmin.queries).toHaveLength(1);
});

test("ordinary legacy, suspended or revoked members cannot release despite edit and assign permissions", async () => {
	for (const options of [
		{ disabled: true },
		{ revoked: true },
		{ policyOff: true },
	]) {
		const scenario = fixture(options);
		await expect(
			requireCustomerReleaseAccess(scenario.db, "actor", "customer"),
		).rejects.toThrow();
		expect(scenario.queries).toHaveLength(0);
	}
	const outside = fixture({ outside: true });
	await expect(
		requireCustomerReleaseAccess(outside.db, "actor", "customer"),
	).rejects.toThrow();
});

test("claim permission revocation is reread before another customer lookup", async () => {
	for (const revoked of ["claim", "poolRead"] as const) {
		const options = { claim: true, poolRead: true };
		const scenario = fixture(options);
		await requireCustomerClaimAccess(scenario.db, "actor", "customer");
		expect(scenario.queries).toHaveLength(1);
		options[revoked] = false;
		await expect(
			requireCustomerClaimAccess(scenario.db, "actor", "customer"),
		).rejects.toThrow();
		expect(scenario.queries).toHaveLength(1);
	}
});

test("suspension removes legacy administrator claim access before record inspection", async () => {
	const options = { policyOff: true, admin: true, disabled: false };
	const scenario = fixture(options);
	await requireCustomerClaimAccess(scenario.db, "actor", "customer");
	options.disabled = true;
	await expect(
		requireCustomerClaimAccess(scenario.db, "actor", "customer"),
	).rejects.toThrow();
	expect(scenario.queries).toHaveLength(1);
});

test("claim configuration reads only after fresh claim access and selects the acting user's limit", async () => {
	const scenario = fixture({ claim: true, poolRead: true });
	const result = await new CustomerPoolTransitionsService(
		scenario.db,
	).claimConfiguration("actor", "customer");
	expect(result.poolVersion).toBe(3);
	expect(result.settings.timezone).toBe("Asia/Shanghai");
	expect(result.limit?.quantity).toBe(3);
	expect(scenario.queries[0]).toHaveProperty("where", {
		id: "customer",
		poolState: "PUBLIC",
		ownerId: null,
	});
	expect(scenario.configReads[1]).toHaveProperty("where.userId", "actor");
	for (const options of [
		{},
		{ claim: true },
		{ claim: true, poolRead: true, disabled: true },
	]) {
		const denied = fixture(options);
		await expect(
			new CustomerPoolTransitionsService(denied.db).claimConfiguration(
				"actor",
				"customer",
			),
		).rejects.toThrow();
		expect(denied.configReads).toHaveLength(0);
	}
	const missing = fixture({
		claim: true,
		poolRead: true,
		missingSettings: true,
	});
	await expect(
		new CustomerPoolTransitionsService(missing.db).claimConfiguration(
			"actor",
			"customer",
		),
	).rejects.toThrow("请先完成公海配置");
});

test("claim configuration rejects invalid customer identifiers before reading permissions or configuration", async () => {
	const scenario = fixture({ claim: true, poolRead: true });
	const service = new CustomerPoolTransitionsService(scenario.db);
	for (const id of ["", " ", "x".repeat(101)])
		await expect(service.claimConfiguration("actor", id)).rejects.toThrow();
	expect(scenario.queries).toHaveLength(0);
	expect(scenario.configReads).toHaveLength(0);
	await service.claimConfiguration("actor", " customer ");
	expect(scenario.queries[0]).toHaveProperty("where.id", "customer");
});
