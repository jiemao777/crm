import { expect, test } from "bun:test";
import { CustomerPoolRuleRunnerService } from "../src/companies/customer-pool-rule-runner.service";

test("boot dispatches existing work even when there are no enabled rules and shutdown stops later ticks", async () => {
	let ruleReads = 0;
	let runReads = 0;
	let dispatched: (() => void) | undefined;
	const dispatchStarted = new Promise<void>((resolve) => {
		dispatched = resolve;
	});
	const runner = new CustomerPoolRuleRunnerService(
		{
			customerPoolRule: {
				findMany: async () => {
					ruleReads++;
					return [];
				},
			},
			customerPoolRuleRun: {
				findMany: async () => {
					runReads++;
					dispatched?.();
					return [];
				},
			},
		} as never,
		{} as never,
	);
	try {
		runner.onApplicationBootstrap();
		await dispatchStarted;
	} finally {
		await runner.onApplicationShutdown();
	}
	const readsAtShutdown = { ruleReads, runReads };
	expect(ruleReads).toBe(1);
	expect(runReads).toBe(1);
	await runner.tick();
	expect({ ruleReads, runReads }).toEqual(readsAtShutdown);
});

test("overlapping ticks do not duplicate work and shutdown waits for the pending scan", async () => {
	let finishScan: (() => void) | undefined;
	const gate = new Promise<void>((resolve) => {
		finishScan = resolve;
	});
	let ruleReads = 0;
	let runReads = 0;
	const runner = new CustomerPoolRuleRunnerService(
		{
			customerPoolRule: {
				findMany: async () => {
					ruleReads++;
					await gate;
					return [];
				},
			},
			customerPoolRuleRun: {
				findMany: async () => {
					runReads++;
					return [];
				},
			},
		} as never,
		{} as never,
	);
	const pending = runner.tick();
	await runner.tick();
	expect(ruleReads).toBe(1);
	let stopped = false;
	const shutdown = runner.onApplicationShutdown().then(() => {
		stopped = true;
	});
	await Promise.resolve();
	expect(stopped).toBe(false);
	finishScan?.();
	await pending;
	await shutdown;
	expect(stopped).toBe(true);
	expect(runReads).toBe(0);
});

test("a failed rule scan does not prevent pending work dispatch or a subsequent retry", async () => {
	let ruleReads = 0;
	let runReads = 0;
	const runner = new CustomerPoolRuleRunnerService(
		{
			customerPoolRule: {
				findMany: async () => {
					ruleReads++;
					if (ruleReads === 1) throw new Error("isolated scan failure");
					return [];
				},
			},
			customerPoolRuleRun: {
				findMany: async () => {
					runReads++;
					return [];
				},
			},
		} as never,
		{} as never,
	);
	try {
		await runner.tick();
		await runner.tick();
		expect(ruleReads).toBe(2);
		expect(runReads).toBe(2);
	} finally {
		await runner.onApplicationShutdown();
	}
});
