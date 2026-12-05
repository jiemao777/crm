import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";

test("release-to-pool route rejects ordinary update permission before constructing request scopes", async () => {
	const database = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true, version: 1 }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["role"],
				teamIds: [],
				managedTeamIds: [],
				version: 1,
			}),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "普通客户编辑",
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "company", action: "update", scope: "all" },
					],
				},
			],
		},
	} as unknown as Db;
	await expect(
		new AccessService(database).requestContext(
			"actor",
			"companies.releaseToPool",
			true,
		),
	).rejects.toBeInstanceOf(ForbiddenException);
});

test("claim route requires independent public read and claim grants before its transactional authorization", async () => {
	let grants = [
		{ resource: "company", action: "read", scope: "all" },
		{ resource: "company", action: "update", scope: "all" },
	];
	const database = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true, version: 1 }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["role"],
				teamIds: [],
				managedTeamIds: [],
				version: 1,
			}),
		},
		accessRole: {
			findMany: async () => [{ id: "role", name: "isolated", grants }],
		},
	} as unknown as Db;
	const service = new AccessService(database);
	await expect(
		service.requestContext("actor", "companies.claimFromPool", true),
	).rejects.toBeInstanceOf(ForbiddenException);
	grants = [{ resource: "customer_pool", action: "claim", scope: "all" }];
	await expect(
		service.requestContext("actor", "companies.claimFromPool", true),
	).rejects.toBeInstanceOf(ForbiddenException);
	grants.push({ resource: "customer_pool", action: "read", scope: "all" });
	const context = await service.requestContext(
		"actor",
		"companies.claimFromPool",
		true,
	);
	expect(context).toHaveProperty("resource", "customer_pool");
	expect(context).toHaveProperty("action", "claim");
	const configuration = await service.requestContext(
		"actor",
		"companies.poolClaimConfiguration",
		false,
	);
	expect(configuration).toHaveProperty("resource", "customer_pool");
	expect(configuration).toHaveProperty("action", "claim");
	grants = [{ resource: "customer_pool", action: "read", scope: "all" }];
	await expect(
		service.requestContext("actor", "companies.poolClaimConfiguration", false),
	).rejects.toBeInstanceOf(ForbiddenException);
	grants = [];
	await expect(
		service.requestContext("actor", "companies.claimFromPool", true),
	).rejects.toBeInstanceOf(ForbiddenException);
});
