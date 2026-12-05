import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerExportQueueService } from "../src/companies/customer-export-queue.service";
import type { CustomerExportRunnerService } from "../src/companies/customer-export-runner.service";

let previousQueueSetting: string | undefined;
beforeEach(() => {
	previousQueueSetting = process.env.CUSTOMER_EXPORT_QUEUE_ENABLED;
	process.env.CUSTOMER_EXPORT_QUEUE_ENABLED = "true";
});
afterEach(() => {
	if (previousQueueSetting === undefined)
		delete process.env.CUSTOMER_EXPORT_QUEUE_ENABLED;
	else process.env.CUSTOMER_EXPORT_QUEUE_ENABLED = previousQueueSetting;
});

test("test-mode export queue starts only when explicitly enabled", async () => {
	const saved = new Map([
		["NODE_ENV", process.env.NODE_ENV],
		[
			"CUSTOMER_EXPORT_QUEUE_ENABLED",
			process.env.CUSTOMER_EXPORT_QUEUE_ENABLED,
		],
		["CUSTOMER_EXPORT_STORAGE_DIR", process.env.CUSTOMER_EXPORT_STORAGE_DIR],
	]);
	let scans = 0;
	const db = {
		customerExportJob: {
			findMany: async () => {
				scans++;
				return [];
			},
		},
	} as unknown as Db;
	const runner = {} as CustomerExportRunnerService;
	try {
		process.env.NODE_ENV = "test";
		process.env.CUSTOMER_EXPORT_STORAGE_DIR = "fixture-root";
		for (const setting of [undefined, "false", "true"]) {
			if (setting === undefined)
				delete process.env.CUSTOMER_EXPORT_QUEUE_ENABLED;
			else process.env.CUSTOMER_EXPORT_QUEUE_ENABLED = setting;
			const queue = new CustomerExportQueueService(db, runner);
			queue.onApplicationBootstrap();
			await queue.onApplicationShutdown();
			expect(scans).toBe(setting === "true" ? 1 : 0);
		}
	} finally {
		for (const [key, value] of saved) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}
});

test("export queue prevents overlapping scans and shutdown waits for the current job without starting another", async () => {
	let scans = 0;
	const executed: string[] = [];
	let release: () => void = () => {};
	let started: () => void = () => {};
	const ready = new Promise<void>((resolve) => {
		started = resolve;
	});
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const db = {
		customerExportJob: {
			findMany: async (input: { take: number }) => {
				scans++;
				expect(input.take).toBe(5);
				return [{ id: "first" }, { id: "second" }];
			},
		},
	} as unknown as Db;
	const runner = {
		run: async (id: string, root: string) => {
			expect(root).toBe("fixture-root");
			executed.push(id);
			started();
			await held;
		},
	} as unknown as CustomerExportRunnerService;
	const queue = new CustomerExportQueueService(db, runner);
	const first = queue.tick("fixture-root");
	await ready;
	await queue.tick("fixture-root");
	expect(scans).toBe(1);
	let stopped = false;
	const shutdown = queue.onApplicationShutdown().then(() => {
		stopped = true;
	});
	await Promise.resolve();
	expect(stopped).toBe(false);
	release();
	await first;
	await shutdown;
	expect(stopped).toBe(true);
	expect(executed).toEqual(["first"]);
	await queue.tick("fixture-root");
	expect(scans).toBe(1);
});

test("export queue contains scan and job errors and remains usable on subsequent ticks", async () => {
	let scans = 0;
	const executed: string[] = [];
	const db = {
		customerExportJob: {
			findMany: async () => {
				scans++;
				if (scans === 1) throw new Error("Database unavailable");
				return [{ id: "first" }, { id: "second" }];
			},
		},
	} as unknown as Db;
	const runner = {
		run: async (id: string) => {
			executed.push(id);
			if (id === "first") throw new Error("Worker unavailable");
		},
	} as unknown as CustomerExportRunnerService;
	const queue = new CustomerExportQueueService(db, runner);
	await queue.tick(null);
	expect(scans).toBe(0);
	await queue.tick("fixture-root");
	await queue.tick("fixture-root");
	expect(scans).toBe(2);
	expect(executed).toEqual(["first", "second"]);
	await queue.onApplicationShutdown();
});
