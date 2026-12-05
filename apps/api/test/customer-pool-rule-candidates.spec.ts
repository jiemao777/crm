import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { customerPoolRuleCandidates } from "../src/companies/customer-pool-rule-candidates";

function fixture() {
	let enabled = true;
	let disabledAt: Date | null = null;
	let reads = 0;
	const now = new Date("2026-10-09T00:00:00Z");
	const db = {
		member: { findUnique: async () => ({ role: "admin" }) },
		user: { findUnique: async () => ({ disabledAt }) },
		customerPoolSettings: { findUnique: async () => null },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerPoolRule: {
			findUnique: async () => ({
				id: "rule",
				version: 4,
				configuredById: "admin",
				target: { kind: "STAGE", stageId: null },
				enabled,
				startsAt: new Date("2026-10-01"),
				condition: "NO_CONTACT",
				days: 7,
			}),
		},
		customerFollowRuleSettings: { findUnique: async () => null },
		customerPoolWhitelist: { findMany: async () => [{ userId: "protected" }] },
		company: {
			findMany: async (args: unknown) => {
				reads += 1;
				expect(args).toHaveProperty("where.AND.1", {
					poolState: "PRIVATE",
					createdAt: { lte: new Date("2026-10-02T00:00:00Z") },
				});
				expect(args).toHaveProperty("where.AND.2.OR.1.ownerId.notIn", [
					"protected",
				]);
				expect(args).toHaveProperty(
					"where.AND.3.NOT.OR.1.emailThreads.some.messages.some.sentAt",
					{ gte: new Date("2026-10-02T00:00:00Z"), lte: now },
				);
				expect(args).toHaveProperty("take");
				expect(args).toHaveProperty("select", {
					id: true,
					ownerId: true,
					poolVersion: true,
				});
				return [{ id: "company", ownerId: "owner", poolVersion: 3 }];
			},
		},
	} as unknown as Db;
	return {
		db,
		now,
		disableRule: () => {
			enabled = false;
		},
		disableUser: () => {
			disabledAt = now;
		},
		reads: () => reads,
	};
}

test("rule candidates combine current scope, private state, whitelist and bounded communication", async () => {
	const f = fixture();
	expect(await customerPoolRuleCandidates(f.db, "rule", f.now)).toEqual({
		ruleId: "rule",
		ruleVersion: 4,
		checkedAt: f.now.toISOString(),
		candidates: [{ id: "company", ownerId: "owner", poolVersion: 3 }],
		nextCursor: null,
	});
	f.disableRule();
	expect(
		(await customerPoolRuleCandidates(f.db, "rule", f.now)).candidates,
	).toEqual([]);
	expect(f.reads()).toBe(1);
});

test("candidate enumeration rejects disabled configurers and invalid boundaries before company reads", async () => {
	const f = fixture();
	f.disableUser();
	await expect(customerPoolRuleCandidates(f.db, "rule", f.now)).rejects.toThrow(
		"停用",
	);
	await expect(
		customerPoolRuleCandidates(f.db, "rule", new Date(NaN)),
	).rejects.toThrow("无效");
	await expect(
		customerPoolRuleCandidates(f.db, "rule", f.now, 201),
	).rejects.toThrow("无效");
	await expect(
		customerPoolRuleCandidates(f.db, "rule", f.now, 100, " "),
	).rejects.toThrow("无效");
	expect(f.reads()).toBe(0);
});

test("candidate pages expose a stable continuation cursor without skipping rows by offset", async () => {
	const f = fixture();
	const first = await customerPoolRuleCandidates(f.db, "rule", f.now, 1);
	expect(first.nextCursor).toBe("company");
	f.db.company.findMany = (async (args: unknown) => {
		expect(args).toHaveProperty("where.AND.4", { id: { gt: "company" } });
		expect(args).toHaveProperty("orderBy", { id: "asc" });
		expect(args).not.toHaveProperty("skip");
		return [];
	}) as typeof f.db.company.findMany;
	const final = await customerPoolRuleCandidates(
		f.db,
		"rule",
		f.now,
		1,
		first.nextCursor!,
	);
	expect(final.candidates).toEqual([]);
	expect(final.nextCursor).toBeNull();
	expect(final.checkedAt).toBe(first.checkedAt);
});

test("configured contact events drive candidates and unavailable sources stop enumeration", async () => {
	const f = fixture();
	f.db.customerFollowRuleSettings.findUnique = (async () => ({
		events: ["refer_receive_mail"],
		version: 1,
	})) as unknown as typeof f.db.customerFollowRuleSettings.findUnique;
	let reads = 0;
	f.db.company.findMany = (async (args: unknown) => {
		reads++;
		expect(args).toHaveProperty(
			"where.AND.3.NOT.OR.0.OR.0.emailThreads.some.messages.some.direction",
			"INBOUND",
		);
		expect(args).toHaveProperty(
			"where.AND.3.NOT.OR.0.OR.1.deals.some.emailThreads.some.messages.some.direction",
			"INBOUND",
		);
		return [];
	}) as typeof f.db.company.findMany;
	await customerPoolRuleCandidates(f.db, "rule", f.now);
	expect(reads).toBe(1);
	f.db.customerFollowRuleSettings.findUnique = (async () => ({
		events: ["refer_contact_send_message"],
		version: 2,
	})) as unknown as typeof f.db.customerFollowRuleSettings.findUnique;
	await expect(customerPoolRuleCandidates(f.db, "rule", f.now)).rejects.toThrow(
		"尚未接入",
	);
	expect(reads).toBe(1);
});
