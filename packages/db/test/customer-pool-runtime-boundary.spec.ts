import { expect, test } from "bun:test";
import { recordAccessScope, recordActionAllowed } from "../src/access-runtime";
import type { Db } from "../src/client";

test("background customer access checks private state before administrator and legacy bypasses", async () => {
	for (const enabled of [true, false]) {
		for (const role of ["admin", "member"]) {
			const database = {
				user: { findUnique: async () => ({ disabledAt: null }) },
				member: { findUnique: async () => ({ role }) },
				accessPolicy: { findUnique: async () => ({ enabled }) },
				accessMember: {
					findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
				},
				accessRole: {
					findMany: async () => [
						{
							grants: [{ resource: "company", action: "update", scope: "all" }],
						},
					],
				},
				company: {
					findUnique: async ({
						where,
					}: {
						where: { id: string; poolState?: string };
					}) => {
						expect(where.poolState).toBe("PRIVATE");
						return where.id === "private" ? { ownerId: null } : null;
					},
				},
			} as unknown as Db;
			expect(
				await recordActionAllowed(database, "actor", "company", "public"),
			).toBe(false);
			expect(
				await recordActionAllowed(database, "actor", "company", "missing"),
			).toBe(false);
			expect(
				await recordActionAllowed(database, "actor", "company", "private"),
			).toBe(true);
			expect(
				await recordAccessScope(database, "actor", "company", "update"),
			).toEqual({ poolState: "PRIVATE" });
		}
	}
});

test("release capability requires independent release permission and access to read the same customer", async () => {
	let enabled = true;
	let grants = [{ resource: "company", action: "release", scope: "all" }];
	const database = {
		user: { findUnique: async () => ({ disabledAt: null }) },
		member: { findUnique: async () => ({ role: "member" }) },
		accessPolicy: { findUnique: async () => ({ enabled }) },
		accessMember: {
			findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
		},
		accessRole: { findMany: async () => [{ grants }] },
		company: { findUnique: async () => ({ ownerId: "other" }) },
	} as unknown as Db;
	expect(
		await recordActionAllowed(
			database,
			"actor",
			"company",
			"private",
			"release",
		),
	).toBe(false);
	grants.push({ resource: "company", action: "read", scope: "own" });
	expect(
		await recordActionAllowed(
			database,
			"actor",
			"company",
			"private",
			"release",
		),
	).toBe(false);
	grants = [
		{ resource: "company", action: "read", scope: "all" },
		{ resource: "company", action: "update", scope: "all" },
	];
	expect(
		await recordActionAllowed(
			database,
			"actor",
			"company",
			"private",
			"release",
		),
	).toBe(false);
	grants.push({ resource: "company", action: "release", scope: "all" });
	expect(
		await recordActionAllowed(
			database,
			"actor",
			"company",
			"private",
			"release",
		),
	).toBe(true);
	enabled = false;
	expect(
		await recordActionAllowed(
			database,
			"actor",
			"company",
			"private",
			"release",
		),
	).toBe(false);
	expect(
		await recordActionAllowed(
			database,
			"actor",
			"contact",
			"private",
			"release",
		),
	).toBe(false);
});
