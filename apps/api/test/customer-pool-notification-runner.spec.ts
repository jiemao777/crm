import { expect, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import { Logger } from "@nestjs/common";
import { CustomerPoolNotificationRunnerService } from "../src/companies/customer-pool-notification-runner.service";

test("failing notification rules advance to later rules and retry after wraparound", async () => {
	const warnings: unknown[] = [];
	const warning = spyOn(Logger.prototype, "warn").mockImplementation(
		(value: unknown) => {
			warnings.push(value);
		},
	);
	const rules = Array.from({ length: 11 }, (_, index) => ({
		id: `rule-${String(index).padStart(2, "0")}`,
	}));
	const visits: string[] = [];
	const tx = {
		customerPoolNotification: { findMany: async () => [] },
		customerPoolSettings: {
			findUnique: async () => ({ notificationLeadDays: 1, version: 1 }),
		},
		customerPoolRule: {
			findUnique: async (input: { where: { id: string } }) => {
				visits.push(input.where.id);
				if (input.where.id !== "rule-10")
					throw Error("private-recipient@example.test frozen body");
				return null;
			},
		},
	};
	const runner = new CustomerPoolNotificationRunnerService({
		$transaction: async (operation: (client: unknown) => Promise<unknown>) =>
			operation(tx),
		customerPoolNotification: { findMany: async () => [] },
		customerPoolRule: {
			findFirst: async (input: {
				where: { id?: { gt?: string; gte?: string } };
			}) =>
				rules.find(
					(rule) =>
						!input.where.id ||
						(input.where.id.gt
							? rule.id > input.where.id.gt
							: rule.id >= (input.where.id.gte ?? "")),
				) ?? null,
		},
	} as unknown as Db);
	try {
		await runner.tick();
		expect(visits).toEqual(rules.slice(0, 10).map((rule) => rule.id));
		await runner.tick();
		expect(visits.at(-1)).toBe("rule-10");
		expect(visits).toHaveLength(11);
		await runner.tick();
		expect(visits.slice(11)).toEqual(rules.slice(0, 10).map((rule) => rule.id));
		expect(warnings).toHaveLength(20);
		expect(
			warnings.every(
				(value) =>
					JSON.stringify(value) ===
					JSON.stringify({
						message: "Customer pool notification rule needs retry",
						operation: "customer.pool.notification.enqueue",
						result: "deferred",
					}),
			),
		).toBe(true);
	} finally {
		await runner.onApplicationShutdown();
		warning.mockRestore();
	}
});

test("a full page of failing reminders cannot starve the next page and is revisited after wraparound", async () => {
	const warnings: unknown[] = [];
	const warning = spyOn(Logger.prototype, "warn").mockImplementation(
		(value: unknown) => {
			warnings.push(value);
		},
	);
	const priorSending = process.env.MAIL_SENDING_ENABLED;
	process.env.MAIL_SENDING_ENABLED = "false";
	const tasks = Array.from({ length: 26 }, (_, index) => ({
		id: `task-${String(index).padStart(2, "0")}`,
	}));
	const visits: string[] = [];
	const tx = {
		customerPoolNotification: {
			findMany: async () => [],
			findUnique: async (input: { where: { id: string } }) => {
				visits.push(input.where.id);
				if (input.where.id !== "task-25")
					throw new Error("private-recipient@example.test frozen body");
				return null;
			},
		},
	};
	const runner = new CustomerPoolNotificationRunnerService({
		$transaction: async (operation: (client: unknown) => Promise<unknown>) =>
			operation(tx),
		customerPoolNotification: {
			findMany: async (input: {
				where: { id?: { gt: string } };
				take: number;
			}) =>
				tasks
					.filter((task) => !input.where.id || task.id > input.where.id.gt)
					.slice(0, input.take),
		},
		customerPoolRule: { findFirst: async () => null },
	} as unknown as Db);
	try {
		await runner.tick();
		expect(visits).toEqual(tasks.slice(0, 25).map((task) => task.id));
		await runner.tick();
		expect(visits.at(-1)).toBe("task-25");
		expect(visits).toHaveLength(26);
		await runner.tick();
		expect(visits.slice(26)).toEqual(tasks.slice(0, 25).map((task) => task.id));
		expect(warnings).toHaveLength(50);
		expect(
			warnings.every(
				(value) =>
					JSON.stringify(value) ===
					JSON.stringify({
						message: "Customer pool notification task needs retry",
						operation: "customer.pool.notification.process",
						result: "deferred",
					}),
			),
		).toBe(true);
	} finally {
		await runner.onApplicationShutdown();
		warning.mockRestore();
		if (priorSending === undefined) delete process.env.MAIL_SENDING_ENABLED;
		else process.env.MAIL_SENDING_ENABLED = priorSending;
	}
});

test("notification shutdown waits for a live scan and overlapping ticks do not duplicate it", async () => {
	let release: (() => void) | undefined;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let reads = 0;
	const runner = new CustomerPoolNotificationRunnerService({
		$transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
			operation({ customerPoolNotification: { findMany: async () => [] } }),
		customerPoolNotification: {
			findMany: async () => {
				reads++;
				await gate;
				return [];
			},
		},
		customerPoolRule: { findFirst: async () => null },
	} as unknown as Db);
	const tick = runner.tick();
	await runner.tick();
	let stopped = false;
	const shutdown = runner.onApplicationShutdown().then(() => {
		stopped = true;
	});
	expect(reads).toBe(0);
	expect(stopped).toBe(false);
	release?.();
	await tick;
	await shutdown;
	await runner.tick();
	expect(stopped).toBe(true);
	expect(reads).toBe(1);
});

test("notification scans retry after a temporary database failure", async () => {
	let reads = 0;
	let ruleReads = 0;
	const runner = new CustomerPoolNotificationRunnerService({
		$transaction: async (operation: (tx: unknown) => Promise<unknown>) =>
			operation({ customerPoolNotification: { findMany: async () => [] } }),
		customerPoolNotification: {
			findMany: async () => {
				reads++;
				if (reads === 1) throw new Error("isolated temporary database failure");
				return [];
			},
		},
		customerPoolRule: {
			findFirst: async () => {
				ruleReads++;
				return null;
			},
		},
	} as unknown as Db);
	try {
		await runner.tick();
		await runner.tick();
		expect(reads).toBe(2);
		expect(ruleReads).toBe(1);
	} finally {
		await runner.onApplicationShutdown();
	}
});
