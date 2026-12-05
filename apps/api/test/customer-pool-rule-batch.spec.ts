import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { ConflictException } from "@nestjs/common";
import { customerPoolAutoReleaseInput } from "../src/companies/customer-pool-auto-release.contracts";
import {
	customerPoolRuleBatch,
	customerPoolRuleRequestId,
} from "../src/companies/customer-pool-rule-batch";

test("rule recovery identity is stable and changes with either rule or pool version", () => {
	const requestId = customerPoolRuleRequestId("rule", 1, "company", 2);
	expect(requestId).toBe(customerPoolRuleRequestId("rule", 1, "company", 2));
	expect(requestId).not.toBe(
		customerPoolRuleRequestId("rule", 2, "company", 2),
	);
	expect(requestId).not.toBe(
		customerPoolRuleRequestId("rule", 1, "company", 3),
	);
	expect(
		customerPoolAutoReleaseInput.safeParse({
			ruleId: "rule",
			ruleVersion: 1,
			companyId: "company",
			poolVersion: 2,
			requestId,
		}).success,
	).toBe(true);
});

test("a conflict only skips a customer after a fresh eligibility query excludes it", async () => {
	let reads = 0;
	const db = {
		member: { findUnique: async () => ({ role: "admin" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		customerPoolSettings: { findUnique: async () => null },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerPoolRule: {
			findUnique: async () => ({
				id: "rule",
				version: 1,
				configuredById: "admin",
				target: { kind: "STAGE", stageId: null },
				enabled: true,
				startsAt: new Date("2026-01-01"),
				condition: "NO_CONTACT",
				days: 7,
			}),
		},
		customerFollowRuleSettings: { findUnique: async () => null },
		customerPoolWhitelist: { findMany: async () => [] },
		company: {
			findMany: async (args: unknown) => {
				reads += 1;
				if (reads === 1)
					return [{ id: "customer", ownerId: "owner", poolVersion: 2 }];
				expect(args).toHaveProperty("where.AND.4", { id: "customer" });
				return [];
			},
		},
	} as unknown as Db;
	const result = await customerPoolRuleBatch(
		db,
		{
			autoRelease: async () => {
				throw new ConflictException("eligibility changed");
			},
		},
		"rule",
		new Date("2026-10-09T00:00:00Z"),
	);
	expect(result.status).toBe("complete");
	expect(result.completed).toEqual([]);
	expect(result.skipped).toEqual(["customer"]);
	expect(result.failed).toBeNull();
	expect(reads).toBe(2);
});

test("failed automatic batch preserves its starting cursor and uses the same request identity on retry", async () => {
	const db = {
		member: { findUnique: async () => ({ role: "admin" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		customerPoolSettings: { findUnique: async () => null },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerPoolRule: {
			findUnique: async () => ({
				id: "rule",
				version: 1,
				configuredById: "admin",
				target: { kind: "STAGE", stageId: null },
				enabled: true,
				startsAt: new Date("2026-01-01"),
				condition: "NO_CONTACT",
				days: 7,
			}),
		},
		customerFollowRuleSettings: { findUnique: async () => null },
		customerPoolWhitelist: { findMany: async () => [] },
		company: {
			findMany: async () => [
				{ id: "b", ownerId: "owner", poolVersion: 2 },
				{ id: "c", ownerId: "owner", poolVersion: 2 },
			],
		},
	} as unknown as Db;
	const attempts: string[] = [];
	const transitions = {
		autoRelease: async (input: { companyId: string; requestId: string }) => {
			attempts.push(input.requestId);
			if (input.companyId === "c") throw new Error("temporary failure");
			return {
				eventId: "event",
				companyId: input.companyId,
				poolVersion: 3,
				kind: "AUTO_RELEASE" as const,
			};
		},
	};
	const now = new Date("2026-10-09T00:00:00Z");
	const first = await customerPoolRuleBatch(db, transitions, "rule", now, "a");
	expect(first.status).toBe("retry");
	expect(first.nextCursor).toBe("a");
	expect(first.completed).toEqual([{ companyId: "b", eventId: "event" }]);
	expect(first.failed?.companyId).toBe("c");
	await customerPoolRuleBatch(db, transitions, "rule", now, "a");
	expect(attempts[0]).toBe(attempts[2]);
	expect(attempts[1]).toBe(attempts[3]);
	await expect(
		customerPoolRuleBatch(db, transitions, "rule", now, "a", 2),
	).rejects.toThrow("版本已变更");
	expect(attempts).toHaveLength(4);
});
