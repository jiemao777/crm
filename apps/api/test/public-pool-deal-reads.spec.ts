import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import {
	poolDealReadScope,
	widenPublicPoolDealReads,
} from "../src/access/public-pool-deal-reads";
import { dealListInput } from "../src/deals/deals.contracts";
import { DealsService } from "../src/deals/deals.service";

function accessDatabase(grants: AccessGrant[]) {
	const known: Record<string, Record<string, unknown>> = {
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
			findMany: async () => [],
		},
		accessRole: {
			findMany: async () => [{ id: "role", name: "Role", grants }],
		},
		customerPoolSettings: { findUnique: async () => null },
	};
	return new Proxy(known, {
		get: (target, model: string) =>
			target[model] ?? {
				findMany: async () => [],
				findUnique: async () => null,
				findFirst: async () => null,
				count: async () => 0,
			},
	}) as unknown as Db;
}

test("public-pool deals are readable by their owner, or by everyone with public-pool all read", () => {
	expect(poolDealReadScope("actor", [])).toEqual({
		ownerId: "actor",
		company: { is: { poolState: "PUBLIC" } },
	});
	expect(
		poolDealReadScope("actor", [
			{ resource: "customer_pool", action: "read", scope: "all" },
		]),
	).toEqual({ company: { is: { poolState: "PUBLIC" } } });
});

test("widening keeps writes on the original private scopes", () => {
	const deal = { company: { is: { poolState: "PRIVATE" } } };
	const order = { deal: { is: deal } };
	const scopes: Record<string, Record<string, unknown>> = {
		Deal: deal,
		Company: { poolState: "PRIVATE" },
		SalesOrder: order,
		Contact: { id: { in: [] } },
	};
	const writeScopes: Record<string, Record<string, unknown>> = {
		SalesOrder: order,
	};
	const publicDeal = poolDealReadScope("actor", []);
	widenPublicPoolDealReads(scopes, writeScopes, publicDeal);
	expect(scopes.Deal).toEqual({ OR: [deal, publicDeal] });
	expect(scopes.SalesOrder).toEqual({
		OR: [
			order,
			{
				OR: [
					{ deal: { is: publicDeal } },
					{
						dealId: null,
						company: { is: { poolState: "PUBLIC", ownerId: "actor" } },
					},
				],
			},
		],
	});
	expect(scopes.Company).toEqual({
		OR: [
			{ poolState: "PRIVATE" },
			{
				poolState: "PUBLIC",
				OR: [
					{ deals: { some: { ownerId: "actor" } } },
					{ ownerId: "actor", quotations: { some: { dealId: null } } },
					{
						ownerId: "actor",
						salesOrders: { some: { dealId: null, legacySource: null } },
					},
				],
			},
		],
	});
	expect(scopes.Contact).toEqual({ id: { in: [] } });
	expect(writeScopes.Deal).toEqual(deal);
	expect(writeScopes.Company).toEqual({ poolState: "PRIVATE" });
	expect(writeScopes.SalesOrder).toEqual(order);
	expect(scopes.Quotation).toBeUndefined();
});

test("only deal queries widen the request context", async () => {
	const grants: AccessGrant[] = [
		{ resource: "company", action: "read", scope: "own" },
		{ resource: "company", action: "update", scope: "own" },
	];
	const service = new AccessService(accessDatabase(grants));
	const read = await service.requestContext("actor", "deals.list", false);
	expect(read?.publicPoolDealReads).toBe(true);
	expect(JSON.stringify(read?.scopes.Deal)).toContain('"PUBLIC"');
	expect(JSON.stringify(read?.writeScopes?.Deal)).not.toContain('"PUBLIC"');
	const write = await service.requestContext("actor", "deals.update", true);
	expect(write?.publicPoolDealReads).toBe(false);
	expect(JSON.stringify(write?.scopes.Deal)).not.toContain('"PUBLIC"');
	const companies = await service.requestContext(
		"actor",
		"companies.list",
		false,
	);
	expect(companies?.publicPoolDealReads).toBe(false);
	expect(JSON.stringify(companies?.scopes.Company)).not.toContain('"PUBLIC"');
});

test("sales approval and assigned milestone access do not imply customer writes", async () => {
	const explicit = new AccessService(
		accessDatabase([
			{ resource: "sales_order", action: "approve", scope: "all" },
			{ resource: "sales_order", action: "track", scope: "all" },
		]),
	);
	const approval = await explicit.requestContext(
		"actor",
		"deals.reviewSalesOrder",
		true,
	);
	const milestone = await explicit.requestContext(
		"actor",
		"deals.saveSalesMilestone",
		true,
	);
	expect(approval?.resource).toBe("sales_order");
	expect(approval?.action).toBe("approve");
	expect(milestone?.resource).toBe("sales_order");
	expect(milestone?.action).toBe("track");
	expect(approval?.writeScopes?.Company).toEqual({ id: { in: [] } });
	expect(milestone?.writeScopes?.Company).toEqual({ id: { in: [] } });
	await expect(
		explicit.requestContext("actor", "deals.updateOrder", true),
	).rejects.toThrow("没有执行此操作的权限");

	const customerUpdater = new AccessService(
		accessDatabase([
			{ resource: "company", action: "read", scope: "own" },
			{ resource: "company", action: "update", scope: "own" },
		]),
	);
	expect(
		await customerUpdater.requestContext(
			"actor",
			"deals.saveSalesMilestone",
			true,
		),
	).toBeTruthy();
	await expect(
		customerUpdater.requestContext("actor", "deals.reviewSalesOrder", true),
	).rejects.toThrow("没有执行此操作的权限");
});

test("the deal service drops its private-only boundary only inside a widened context", async () => {
	const wheres: unknown[] = [];
	const db = {
		deal: {
			findMany: async (args: { where: unknown }) => {
				wheres.push(args.where);
				return [];
			},
			count: async () => 0,
			groupBy: async () => [],
		},
	} as unknown as Db;
	const service = new DealsService(db, null as never, null as never);
	await service.list(dealListInput.parse({}));
	expect(JSON.stringify(wheres[0])).toContain('"PRIVATE"');
	wheres.length = 0;
	await withAccess(
		{ userId: "actor", grants: [], scopes: {}, publicPoolDealReads: true },
		() => service.list(dealListInput.parse({})),
	);
	expect(JSON.stringify(wheres[0])).not.toContain('"PRIVATE"');
});
