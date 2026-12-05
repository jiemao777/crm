import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { z } from "zod";
import type { CustomerFollowTaskBatchService } from "../src/companies/customer-follow-task-batch.service";
import type { CustomerFollowTaskReconcileService } from "../src/companies/customer-follow-task-reconcile.service";
import { CustomerFollowTaskRunnerService } from "../src/companies/customer-follow-task-runner.service";
import { CustomerFollowTaskConcurrencyException } from "../src/companies/customer-follow-task-transaction";

test("member executor scan preserves the selected range when advancing its cursor", async () => {
	const ranges: unknown[] = [];
	const generated: string[] = [];
	const database = {
		customerFollowTask: { findMany: async () => [] },
		customerFollowTaskRule: {
			findFirst: async () => ({ id: "member-rule" }),
			findUnique: async () => ({
				enabled: true,
				deletedAt: null,
				executorMode: "MEMBER",
				roleIds: [],
				memberIds: ["member-a", "member-b"],
			}),
		},
		accessMember: {
			findFirst: async ({
				where,
			}: {
				where: { userId: { in: string[]; gt?: string } };
			}) => {
				ranges.push(where.userId);
				return { userId: where.userId.gt ? "member-b" : "member-a" };
			},
		},
	} as unknown as Db;
	const batch = {
		generatePage: async (_rule: string, executor: string) => {
			generated.push(executor);
			return { results: [], nextCursor: null };
		},
	} as unknown as CustomerFollowTaskBatchService;
	const runner = new CustomerFollowTaskRunnerService(
		database,
		batch,
		{} as CustomerFollowTaskReconcileService,
	);
	try {
		await runner.tick();
		await runner.tick();
		expect(generated).toEqual(["member-a", "member-b"]);
		expect(ranges).toEqual([
			{ in: ["member-a", "member-b"] },
			{ in: ["member-a", "member-b"], gt: "member-a" },
		]);
	} finally {
		await runner.onApplicationShutdown();
	}
});

test("follow task runner advances past malformed configuration without retrying it forever", async () => {
	const generated: string[] = [];
	const database = {
		customerFollowTask: { findMany: async () => [] },
		customerFollowTaskRule: {
			findFirst: async ({ where }: { where: { id?: { gt: string } } }) =>
				where.id?.gt === "bad-rule" ? { id: "good-rule" } : { id: "bad-rule" },
			findUnique: async () => ({
				enabled: true,
				deletedAt: null,
				roleIds: ["role"],
			}),
		},
		accessMember: { findFirst: async () => ({ userId: "executor" }) },
	} as unknown as Db;
	const batch = {
		generatePage: async (rule: string) => {
			generated.push(rule);
			if (rule === "bad-rule")
				z.object({ mode: z.literal("ALL") }).parse({ mode: "invalid" });
			return { results: [], nextCursor: null };
		},
	} as unknown as CustomerFollowTaskBatchService;
	const runner = new CustomerFollowTaskRunnerService(
		database,
		batch,
		{} as CustomerFollowTaskReconcileService,
	);
	await runner.tick();
	await runner.tick();
	expect(generated).toEqual(["bad-rule", "good-rule"]);
	await runner.onApplicationShutdown();
});

test("follow task runner retries the same company page after exhausted concurrency retries", async () => {
	const calls: unknown[][] = [];
	const database = {
		customerFollowTask: { findMany: async () => [] },
		customerFollowTaskRule: {
			findFirst: async () => ({ id: "rule" }),
			findUnique: async () => ({
				enabled: true,
				deletedAt: null,
				roleIds: ["role"],
			}),
		},
		accessMember: { findFirst: async () => ({ userId: "executor" }) },
	} as unknown as Db;
	const batch = {
		generatePage: async (
			rule: string,
			executor: string,
			_now: Date,
			_limit: number,
			cursor?: string,
		) => {
			calls.push([rule, executor, cursor]);
			if (calls.length === 2)
				throw new CustomerFollowTaskConcurrencyException();
			return {
				results: [],
				nextCursor: calls.length === 1 ? "company-50" : null,
			};
		},
	} as unknown as CustomerFollowTaskBatchService;
	const runner = new CustomerFollowTaskRunnerService(
		database,
		batch,
		{} as CustomerFollowTaskReconcileService,
	);
	await runner.tick();
	await runner.tick();
	await runner.tick();
	expect(calls).toEqual([
		["rule", "executor", undefined],
		["rule", "executor", "company-50"],
		["rule", "executor", "company-50"],
	]);
	await runner.onApplicationShutdown();
});

test("follow task runner resumes company pages and finishes the daily scan", async () => {
	let ruleReads = 0;
	const pages: (string | undefined)[] = [];
	const database = {
		customerFollowTask: { findMany: async () => [] },
		customerFollowTaskRule: {
			findFirst: async ({ where }: { where: { id?: unknown } }) => {
				ruleReads++;
				return where.id ? null : { id: "rule" };
			},
			findUnique: async () => ({
				enabled: true,
				deletedAt: null,
				roleIds: ["role"],
			}),
		},
		accessMember: {
			findFirst: async ({ where }: { where: { userId?: unknown } }) =>
				where.userId ? null : { userId: "executor" },
		},
	} as unknown as Db;
	const batch = {
		generatePage: async (
			_rule: string,
			_executor: string,
			_now: Date,
			limit: number,
			cursor?: string,
		) => {
			pages.push(cursor);
			expect(limit).toBe(50);
			return { results: [], nextCursor: cursor ? null : "company-50" };
		},
	} as unknown as CustomerFollowTaskBatchService;
	const reconcile = {
		reconcile: async () => ({ changed: false }),
	} as unknown as CustomerFollowTaskReconcileService;
	const runner = new CustomerFollowTaskRunnerService(
		database,
		batch,
		reconcile,
	);
	for (let index = 0; index < 5; index++) await runner.tick();
	expect(pages).toEqual([undefined, "company-50"]);
	expect(ruleReads).toBe(2);
	await runner.onApplicationShutdown();
});

test("follow task runner does not overlap and shutdown waits for active work", async () => {
	let finish: () => void = () => {};
	const wait = new Promise<void>((resolve) => {
		finish = resolve;
	});
	let reads = 0;
	let generated = 0;
	const database = {
		customerFollowTask: {
			findMany: async () => {
				reads++;
				return [{ id: "task" }];
			},
		},
	} as unknown as Db;
	const batch = {
		generatePage: async () => {
			generated++;
			return { results: [], nextCursor: null };
		},
	} as unknown as CustomerFollowTaskBatchService;
	const reconcile = {
		reconcile: async () => {
			await wait;
			return { changed: false };
		},
	} as unknown as CustomerFollowTaskReconcileService;
	const runner = new CustomerFollowTaskRunnerService(
		database,
		batch,
		reconcile,
	);
	const active = runner.tick();
	await runner.tick();
	let stopped = false;
	const shutdown = runner.onApplicationShutdown().then(() => {
		stopped = true;
	});
	expect(stopped).toBe(false);
	finish();
	await active;
	await shutdown;
	await runner.tick();
	expect(reads).toBe(1);
	expect(generated).toBe(0);
	expect(stopped).toBe(true);
});
