import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import {
	dispatchCustomerPoolRuleRuns,
	enqueueCustomerPoolRuleRuns,
} from "../src/companies/customer-pool-rule-dispatch";

test("rule enqueue persists a fixed baseline only after current authorization", async () => {
	const checkedAt = new Date("2026-10-09T00:00:00Z");
	let writes = 0;
	const db = {
		member: { findUnique: async () => ({ role: "admin" }) },
		user: {
			findUnique: async ({ where }: { where: { id: string } }) => ({
				disabledAt: where.id === "disabled" ? checkedAt : null,
			}),
		},
		customerPoolSettings: { findUnique: async () => null },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerPoolRule: {
			findMany: async (args: unknown) => {
				expect(args).toHaveProperty("where", {
					enabled: true,
					startsAt: { lte: checkedAt },
					id: { gt: "before" },
				});
				return [
					{
						id: "r1",
						version: 1,
						configuredById: "admin",
						target: { kind: "STAGE", stageId: null },
					},
					{
						id: "r2",
						version: 1,
						configuredById: "disabled",
						target: { kind: "STAGE", stageId: null },
					},
				];
			},
		},
		customerPoolRuleRun: {
			upsert: async (args: unknown) => {
				writes += 1;
				expect(args).toHaveProperty("create.checkedAt", checkedAt);
				return { id: "run" };
			},
		},
	} as unknown as Db;
	expect(await enqueueCustomerPoolRuleRuns(db, checkedAt, 2, "before")).toEqual(
		{ created: ["run"], rejected: ["r2"], failed: null, nextCursor: "r2" },
	);
	expect(writes).toBe(1);
	db.customerPoolRuleRun.upsert = (async () => {
		throw new Error("database unavailable");
	}) as typeof db.customerPoolRuleRun.upsert;
	expect(await enqueueCustomerPoolRuleRuns(db, checkedAt, 2, "before")).toEqual(
		{ created: [], rejected: [], failed: "r1", nextCursor: "before" },
	);
});

test("dispatch includes expired leases and reports competing acquisition without conversion", async () => {
	const now = new Date();
	let writes = 0;
	const db = {
		customerPoolRuleRun: {
			findMany: async (args: unknown) => {
				expect(args).toHaveProperty("where.OR.1", {
					status: "RUNNING",
					leaseUntil: { lte: now },
				});
				return [{ id: "run", version: 1 }];
			},
			updateMany: async () => ({ count: 0 }),
		},
	} as unknown as Db;
	expect(
		await dispatchCustomerPoolRuleRuns(
			db,
			{
				autoRelease: async () => {
					writes += 1;
					throw new Error("unexpected");
				},
			},
			now,
		),
	).toEqual([{ runId: "run", status: "LEASE_CONFLICT" }]);
	expect(writes).toBe(0);
});
