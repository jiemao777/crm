import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import {
	checkpointCustomerPoolRuleRun,
	createCustomerPoolRuleRun,
	executeCustomerPoolRuleRun,
	leaseCustomerPoolRuleRun,
} from "../src/companies/customer-pool-rule-runs";

test("run identity retains its time baseline and checkpoint requires the current unexpired lease", async () => {
	const now = new Date("2026-10-09T00:00:00Z");
	let leaseId: string | null = null;
	let writes = 0;
	const db = {
		customerPoolRuleRun: {
			upsert: async (args: unknown) => {
				expect(args).toHaveProperty("where.ruleId_ruleVersion_checkedAt", {
					ruleId: "rule",
					ruleVersion: 2,
					checkedAt: now,
				});
				expect(args).toHaveProperty("update", {});
				return { id: "run" };
			},
			updateMany: async (args: {
				where: unknown;
				data: { leaseId: string | null };
			}) => {
				writes += 1;
				if (writes === 1) {
					expect(args).toHaveProperty("where.OR.1", {
						status: "RUNNING",
						leaseUntil: { lte: now },
					});
					leaseId = args.data.leaseId;
				} else {
					expect(args).toHaveProperty("where", {
						id: "run",
						version: 2,
						leaseId,
						status: "RUNNING",
						leaseUntil: { gt: now },
					});
					expect(args.data.leaseId).toBeNull();
				}
				return { count: 1 };
			},
			findFirst: async () => ({ id: "run", version: 2, leaseId }),
		},
	} as unknown as Db;
	await createCustomerPoolRuleRun(db, "rule", 2, now);
	const run = await leaseCustomerPoolRuleRun(db, "run", 1, now);
	await checkpointCustomerPoolRuleRun(db, run, "PENDING", "cursor", null, now);
	expect(writes).toBe(2);
});

test("execution resumes its saved cursor and time baseline and checkpoints the leased version", async () => {
	const checkedAt = new Date("2026-10-09T00:00:00Z");
	let leaseId: string | null = null;
	let checkpoints = 0;
	let conversions = 0;
	let currentRuleVersion = 1;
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
				version: currentRuleVersion,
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
				expect(args).toHaveProperty("where.AND.4", { id: { gt: "a" } });
				expect(args).toHaveProperty(
					"where.AND.3.NOT.OR.1.emailThreads.some.messages.some.sentAt.lte",
					checkedAt,
				);
				return [{ id: "b", poolVersion: 3, ownerId: "owner" }];
			},
		},
		customerPoolRuleRun: {
			updateMany: async (args: {
				where: unknown;
				data: {
					leaseId: string | null;
					status: string;
					cursor?: string | null;
					failureCode?: string | null;
					attempts?: unknown;
				};
			}) => {
				if (args.data.status === "RUNNING") leaseId = args.data.leaseId;
				else {
					checkpoints += 1;
					expect(args).toHaveProperty("where.version", 2);
					expect(args).toHaveProperty("where.leaseId", leaseId);
					expect(args.data.leaseId).toBeNull();
					if (currentRuleVersion === 1) {
						expect(args.data.status).toBe("COMPLETE");
						expect(args.data.attempts).toBe(0);
					} else {
						expect(args.data.status).toBe("FAILED");
						expect(args.data.failureCode).toBe("RULE_CHANGED");
						expect(args.data.cursor).toBe("a");
					}
				}
				return { count: 1 };
			},
			findFirst: async () => ({
				id: "run",
				version: 2,
				ruleId: "rule",
				ruleVersion: 1,
				checkedAt,
				cursor: "a",
				leaseId,
				attempts: 1,
			}),
		},
	} as unknown as Db;
	const transitions = {
		autoRelease: async (
			input: { companyId: string },
			lease?: { id: string; version: number; leaseId: string },
		) => {
			conversions += 1;
			if (!leaseId) throw new Error("fixture lease was not acquired");
			expect(lease).toEqual({ id: "run", version: 2, leaseId });
			return {
				companyId: input.companyId,
				eventId: "event",
				poolVersion: 4,
				kind: "AUTO_RELEASE" as const,
			};
		},
	};
	expect(await executeCustomerPoolRuleRun(db, transitions, "run", 1)).toEqual({
		runId: "run",
		status: "COMPLETE",
		completed: 1,
		nextCursor: null,
	});
	currentRuleVersion = 2;
	expect(await executeCustomerPoolRuleRun(db, transitions, "run", 1)).toEqual({
		runId: "run",
		status: "FAILED",
		completed: 0,
		nextCursor: "a",
	});
	expect(conversions).toBe(1);
	expect(checkpoints).toBe(2);
});

test("lost or expired leases reject acquisition and progress writes", async () => {
	const db = {
		customerPoolRuleRun: { updateMany: async () => ({ count: 0 }) },
	} as unknown as Db;
	const now = new Date();
	await expect(leaseCustomerPoolRuleRun(db, "run", 1, now)).rejects.toThrow(
		"已被领取",
	);
	await expect(
		checkpointCustomerPoolRuleRun(
			db,
			{ id: "run", version: 2, leaseId: "old" },
			"COMPLETE",
			null,
			null,
			now,
		),
	).rejects.toThrow("租约已失效");
});
