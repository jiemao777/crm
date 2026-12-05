import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerMailReplyTaskRunnerService } from "../src/companies/customer-mail-reply-task-runner.service";

test("persistent failures on a full page cannot starve the following event", async () => {
	const rows = Array.from({ length: 26 }, (_, index) => ({
		id: `owned-${String(index).padStart(2, "0")}`,
		createdAt: new Date("2026-10-01T00:00:00Z"),
	}));
	const visited: string[] = [];
	const runner = new CustomerMailReplyTaskRunnerService(
		{
			customerMailReplyEvent: {
				findMany: async (input: { where: { AND: unknown[] } }) =>
					input.where.AND.length > 2 ? rows.slice(25) : rows.slice(0, 25),
			},
		} as unknown as Db,
		{
			process: async (id: string) => {
				visited.push(id);
				if (id !== rows[25]?.id) throw Error("Owned failure");
			},
		} as never,
	);
	Reflect.get(runner, "logger").warn = () => undefined;
	await runner.tick();
	expect(visited).toHaveLength(25);
	await runner.tick();
	expect(visited[25]).toBe(rows[25]?.id);
	await runner.tick();
	expect(visited).toHaveLength(51);
	await runner.onApplicationShutdown();
});

test("overlapping ticks skip work and shutdown waits for current processing", async () => {
	let release = () => {};
	const barrier = new Promise<void>((resolve) => {
		release = resolve;
	});
	let started = () => {};
	const entered = new Promise<void>((resolve) => {
		started = resolve;
	});
	let scans = 0;
	const runner = new CustomerMailReplyTaskRunnerService(
		{
			customerMailReplyEvent: {
				findMany: async () => {
					scans++;
					return [{ id: "owned", createdAt: new Date() }];
				},
			},
		} as unknown as Db,
		{
			process: async () => {
				started();
				await barrier;
			},
		} as never,
	);
	const tick = runner.tick();
	await entered;
	await runner.tick();
	expect(scans).toBe(1);
	let stopped = false;
	const shutdown = runner.onApplicationShutdown().then(() => {
		stopped = true;
	});
	await Promise.resolve();
	expect(stopped).toBe(false);
	release();
	await Promise.all([tick, shutdown]);
	expect(stopped).toBe(true);
	await runner.tick();
	expect(scans).toBe(1);
});
