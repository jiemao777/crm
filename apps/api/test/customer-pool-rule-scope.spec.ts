import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import {
	customerPoolAuthorizedRuleScope,
	customerPoolRuleScope,
} from "../src/companies/customer-pool-rule-scope";

test("revoked or disabled rule configurers cannot resolve execution targets", async () => {
	let reads = 0;
	let disabledAt: Date | null = null;
	const db = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt }) },
		accessPolicy: { findUnique: async () => ({ enabled: true, version: 1 }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: [],
				teamIds: [],
				managedTeamIds: [],
				version: 1,
			}),
		},
		accessRole: { findMany: async () => [] },
		customerGroup: {
			findMany: async () => {
				reads += 1;
				return [];
			},
		},
	} as unknown as Db;
	await expect(
		customerPoolAuthorizedRuleScope(db, "configurer", {
			kind: "GROUP",
			groupId: "root",
		}),
	).rejects.toThrow("失去");
	disabledAt = new Date();
	await expect(
		customerPoolAuthorizedRuleScope(db, "configurer", {
			kind: "GROUP",
			groupId: "root",
		}),
	).rejects.toThrow("停用");
	expect(reads).toBe(0);
});

test("legacy rule targets retain private customers when claim history adds only deal restrictions", async () => {
	const claimedAt = new Date("2026-10-09T00:00:00Z");
	const db = {
		member: { findUnique: async () => ({ role: "admin" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerPoolSettings: {
			findUnique: async () => ({ showHistoricalDealsAfterClaim: false }),
		},
		company: {
			findMany: async () => [
				{
					id: "claimed",
					poolVersion: 3,
					poolEvents: [{ poolVersion: 3, createdAt: claimedAt }],
				},
			],
		},
	} as unknown as Db;
	expect(
		await customerPoolAuthorizedRuleScope(db, "configurer", {
			kind: "STAGE",
			stageId: null,
		}),
	).toEqual({ AND: [{ customerStageId: null }, { poolState: "PRIVATE" }] });
});

test("rule targets resolve current groups, nullable stages and owned segment filters", async () => {
	const db = {
		customerGroup: {
			findMany: async () => [
				{ id: "root", parentId: null },
				{ id: "child", parentId: "root" },
			],
		},
		customerStage: { findUnique: async () => ({ id: "stage" }) },
		customerSegment: {
			findFirst: async (args: { where: unknown }) => {
				expect(args.where).toEqual({ id: "segment", userId: "configurer" });
				return {
					filters: {
						q: " Acme ",
						country: "China",
						owner: "configurer",
						group: "root",
						scope: "followed",
						contactWindow: "last7days",
					},
				};
			},
		},
	} as unknown as Db;
	expect(
		await customerPoolRuleScope(db, "configurer", {
			kind: "GROUP",
			groupId: "root",
		}),
	).toEqual({
		customerGroups: { some: { groupId: { in: ["root", "child"] } } },
	});
	expect(
		await customerPoolRuleScope(db, "configurer", {
			kind: "STAGE",
			stageId: null,
		}),
	).toEqual({ customerStageId: null });
	expect(
		await customerPoolRuleScope(db, "configurer", {
			kind: "STAGE",
			stageId: "stage",
		}),
	).toEqual({ customerStageId: "stage" });
	const now = new Date("2026-10-09T00:00:00Z");
	const segment = await customerPoolRuleScope(
		db,
		"configurer",
		{ kind: "SEGMENT", segmentId: "segment" },
		now,
	);
	expect(segment).toHaveProperty(
		"AND.0.AND.0.OR.0.country.in",
		expect.arrayContaining(["China", "中国", "CN"]),
	);
	expect(segment).toHaveProperty(
		"AND.0.AND.0.OR.1.countryCode.in",
		expect.arrayContaining(["CN"]),
	);
	expect(segment).toHaveProperty("AND.0.ownerId", "configurer");
	expect(segment).toHaveProperty("AND.0.customerGroups.some.groupId", "root");
	expect(segment).toHaveProperty("AND.0.OR.0.name.contains", "Acme");
	expect(segment).toHaveProperty("AND.1", {
		poolState: "PRIVATE",
		customerFollows: { some: { userId: "configurer" } },
	});
	expect(segment).toHaveProperty("AND.2.OR.0.activities.some.OR.0.occurredAt", {
		gte: new Date("2026-10-02T00:00:00Z"),
		lte: now,
	});
});

test("deleted and unavailable rule targets fail instead of broadening the scope", async () => {
	const db = {
		customerGroup: { findMany: async () => [] },
		customerStage: { findUnique: async () => null },
		customerSegment: { findFirst: async () => null },
	} as unknown as Db;
	for (const target of [
		{ kind: "GROUP", groupId: "missing" },
		{ kind: "STAGE", stageId: "missing" },
		{ kind: "SEGMENT", segmentId: "missing" },
	])
		await expect(
			customerPoolRuleScope(db, "configurer", target),
		).rejects.toThrow("重新配置");
});
