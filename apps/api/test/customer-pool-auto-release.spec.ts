import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerPoolTransitionsService } from "../src/companies/customer-pool-transitions.service";
import { withCustomerDuplicateScopeFixture } from "./support/customer-duplicate-scope-fixture";

const input = {
	ruleId: "rule",
	ruleVersion: 1,
	companyId: "company",
	poolVersion: 2,
	requestId: "bdbdbdbd-1111-4111-8111-bdbdbdbdbdbd",
};

function fixture() {
	let event: Record<string, unknown> | null = null;
	let writes = 0;
	let enabled = true;
	let disabledAt: Date | null = null;
	let candidate = true;
	let ruleVersion = 1;
	let updateCount = 1;
	let auditFailure = false;
	const tx = {
		member: { findUnique: async () => ({ role: "admin" }) },
		user: { findUnique: async () => ({ disabledAt }) },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerPoolRule: {
			findUnique: async () => ({
				id: "rule",
				version: ruleVersion,
				configuredById: "admin",
				target: { kind: "STAGE", stageId: null },
				enabled,
				startsAt: new Date("2026-01-01"),
				condition: "NO_CONTACT",
				days: 7,
			}),
		},
		customerFollowRuleSettings: { findUnique: async () => null },
		customerPoolWhitelist: { findMany: async () => [] },
		customerPoolRuleRun: {
			updateMany: async (args: unknown) => {
				expect(args).toHaveProperty("where.leaseId", "lost");
				expect(args).toHaveProperty("where.ruleVersion", 1);
				return { count: 0 };
			},
		},
		company: {
			findMany: async (args: unknown) => {
				expect(args).toHaveProperty("where.AND.4", { id: "company" });
				return candidate
					? [{ id: "company", ownerId: "owner", poolVersion: 2 }]
					: [];
			},
			findFirst: async () => ({
				id: "company",
				ownerId: "owner",
				poolVersion: 2,
			}),
			updateMany: async (args: unknown) => {
				writes += 1;
				expect(args).toHaveProperty("data.poolEntryMethod", "RULE");
				expect(args).toHaveProperty("where.poolVersion", 2);
				return { count: updateCount };
			},
		},
		customerPoolSettings: {
			findUnique: async () => ({
				version: 3,
				showHistoricalDealsAfterClaim: true,
			}),
		},
		customerFollower: { deleteMany: async () => ({ count: 0 }) },
		customerPoolEvent: {
			findUnique: async () => event,
			create: async ({ data }: { data: Record<string, unknown> }) => {
				writes += 1;
				event = { id: "event", ...data };
				return event;
			},
		},
		accessAudit: {
			create: async (args: unknown) => {
				if (auditFailure) throw new Error("audit unavailable");
				writes += 1;
				expect(args).toHaveProperty("data.after.ruleVersion", 1);
			},
		},
	};
	const db = {
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(withCustomerDuplicateScopeFixture(tx));
		},
	} as unknown as Db;
	return {
		service: new CustomerPoolTransitionsService(db),
		writes: () => writes,
		disable: () => {
			enabled = false;
		},
		disableUser: () => {
			disabledAt = new Date();
		},
		noCandidate: () => {
			candidate = false;
		},
		changeRule: () => {
			ruleVersion = 2;
		},
		conflict: () => {
			updateCount = 0;
		},
		failAudit: () => {
			auditFailure = true;
		},
	};
}

test("automatic release persists one transition and recovers a matching request receipt", async () => {
	const f = fixture();
	const result = await f.service.autoRelease(input);
	expect(result).toEqual({
		eventId: "event",
		companyId: "company",
		poolVersion: 3,
		kind: "AUTO_RELEASE",
	});
	expect(await f.service.autoRelease(input)).toEqual(result);
	expect(f.writes()).toBe(3);
	await expect(
		f.service.autoRelease({ ...input, poolVersion: 1 }),
	).rejects.toThrow("同一请求");
	expect(f.writes()).toBe(3);
});

test("current eligibility and rule version failures stop automatic transitions before writes", async () => {
	for (const operation of [
		"noCandidate",
		"changeRule",
		"disableUser",
	] as const) {
		const f = fixture();
		f[operation]();
		await expect(f.service.autoRelease(input)).rejects.toThrow();
		expect(f.writes()).toBe(0);
	}
});

test("conditional update and audit failures cannot produce a successful automatic release result", async () => {
	const conflict = fixture();
	conflict.conflict();
	await expect(conflict.service.autoRelease(input)).rejects.toThrow("公海状态");
	expect(conflict.writes()).toBe(1);
	const audit = fixture();
	audit.failAudit();
	await expect(audit.service.autoRelease(input)).rejects.toThrow(
		"audit unavailable",
	);
	expect(audit.writes()).toBe(2);
});

test("disabled actors cannot recover a previous automatic release receipt", async () => {
	const f = fixture();
	await f.service.autoRelease(input);
	f.disableUser();
	await expect(f.service.autoRelease(input)).rejects.toThrow("停用");
	expect(f.writes()).toBe(3);
});

test("a lost execution lease rejects an automatic conversion before customer writes", async () => {
	const f = fixture();
	await expect(
		f.service.autoRelease(input, { id: "run", version: 2, leaseId: "lost" }),
	).rejects.toThrow("租约已失效");
	expect(f.writes()).toBe(0);
});

test("disabled rules and stale candidate versions reject automatic writes", async () => {
	const disabled = fixture();
	disabled.disable();
	await expect(disabled.service.autoRelease(input)).rejects.toThrow("不符合");
	expect(disabled.writes()).toBe(0);
	const stale = fixture();
	await expect(
		stale.service.autoRelease({ ...input, poolVersion: 1 }),
	).rejects.toThrow("公海状态");
	expect(stale.writes()).toBe(0);
});
