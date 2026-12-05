import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { AccessService } from "../src/access/access.service";

function access(admin: boolean, enabled: boolean) {
	const db = {
		member: { findUnique: async () => ({ role: admin ? "admin" : "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled }) },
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
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "company", action: "update", scope: "all" },
						{ resource: "contact", action: "read", scope: "all" },
						{ resource: "contact", action: "update", scope: "all" },
						{ resource: "customer_pool", action: "read", scope: "all" },
					],
				},
			],
		},
	} as unknown as Db;
	return new AccessService(db);
}

test("normal company scope stays private for administrators, all-company readers and legacy policies", async () => {
	for (const [admin, enabled] of [
		[true, true],
		[false, true],
		[true, false],
		[false, false],
	]) {
		const service = access(admin!, enabled!);
		expect(await service.scope("actor", "company", "read")).toMatchObject({
			poolState: "PRIVATE",
		});
		expect(await service.scope("actor", "company", "update")).toMatchObject({
			poolState: "PRIVATE",
		});
	}
});

test("ordinary contact scopes preserve independent contacts and exclude public customer contacts", async () => {
	for (const admin of [true, false]) {
		for (const enabled of [true, false]) {
			for (const action of ["read", "update"] as const) {
				expect(
					await access(admin, enabled).scope("actor", "contact", action),
				).toEqual({
					OR: [
						{ companyId: null },
						{ company: { is: { poolState: "PRIVATE" } } },
					],
				});
			}
		}
	}
});
