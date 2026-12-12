import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { AccessService } from "../src/access/access.service";
import { SearchService } from "../src/search/search.service";

function fixture() {
	const reads = { member: 0, roles: 0, receipts: 0 };
	const grants: AccessGrant[] = [
		{ resource: "company", action: "read", scope: "own" },
		{ resource: "company", action: "duplicate_search", scope: "all" },
		{ resource: "receipt", action: "read", scope: "all" },
	];
	const empty = { findMany: async () => [] };
	const db = {
		member: {
			findUnique: async () => {
				reads.member++;
				return { role: "member" };
			},
		},
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: { findUnique: async () => ({ roleIds: ["a", "b"] }) },
		accessRole: {
			findMany: async () => {
				reads.roles++;
				return [
					{ id: "a", grants },
					{ id: "b", grants },
				];
			},
		},
		customerPoolSettings: { findUnique: async () => null },
		accessMailboxGrant: empty,
		company: empty,
		deal: empty,
		contact: empty,
		salesOrder: empty,
		supplier: empty,
		receipt: {
			findMany: async (query: unknown) => {
				reads.receipts++;
				expect(query).toHaveProperty("where.company.is.AND.0", {
					poolState: "PRIVATE",
				});
				expect(JSON.stringify(query)).toContain("actor");
				return [{ id: "receipt", receiptNumber: "100" }];
			},
		},
		$queryRaw: async () => [],
		$executeRaw: async () => 1,
	} as unknown as Db;
	return { db, reads, grants };
}

test("quick search shares one permission read across trade groups and observes revoked grants on the next search", async () => {
	const { db, reads, grants } = fixture();
	const search = new SearchService(db);
	expect(
		(await search.quick("100", "actor")).hits.map((row) => row.kind),
	).toEqual(["receipt"]);
	expect(reads).toEqual({ member: 1, roles: 1, receipts: 1 });
	grants.length = 0;
	expect((await search.quick("100", "actor")).hits).toEqual([]);
	expect(reads).toEqual({ member: 2, roles: 2, receipts: 1 });
});

test("duplicate search requires both grants and preserves the separate contact scope", async () => {
	const { db, reads, grants } = fixture();
	const access = new AccessService(db);
	const scopes = await access.duplicateSearchScopes("actor");
	expect(scopes.contact).toEqual({ id: { in: [] } });
	expect(reads.roles).toBe(1);
	const read = grants.shift()!;
	await expect(access.duplicateSearchScopes("actor")).rejects.toThrow("权限");
	grants.splice(0, grants.length, read);
	await expect(access.duplicateSearchScopes("actor")).rejects.toThrow("权限");
});
