import { afterEach, describe, expect, it } from "bun:test";
import type { ConfigService } from "@nestjs/config";
import type { EnvironmentVariables } from "../src/config/env.validation";
import type { GoogleSyncService } from "../src/google/google-sync.service";
import {
	LOCAL_SYNC_INTERVAL_MS,
	LocalSyncSchedulerService,
} from "../src/google/local-sync-scheduler.service";

const schedulers: LocalSyncSchedulerService[] = [];

function schedulerFor(
	environment: "development" | "test" | "production",
	runDue: () => Promise<unknown>,
): LocalSyncSchedulerService {
	const sync = { runDue } as GoogleSyncService;
	const config = {
		get: (key: string) => (key === "NODE_ENV" ? environment : undefined),
	} as unknown as ConfigService<EnvironmentVariables, true>;
	const scheduler = new LocalSyncSchedulerService(sync, config);
	schedulers.push(scheduler);
	return scheduler;
}

afterEach(async () => {
	await Promise.all(
		schedulers.splice(0).map((scheduler) => scheduler.onApplicationShutdown()),
	);
});

describe("LocalSyncSchedulerService", () => {
	it("explicitly enables mail-only sync in test without starting calendar sync", async () => {
		let mailCalls = 0;
		let combinedCalls = 0;
		const scheduler = new LocalSyncSchedulerService(
			{
				runMailDue: async () => {
					mailCalls++;
				},
				runDue: async () => {
					combinedCalls++;
				},
			} as never,
			{
				get: (key: string) =>
					({
						NODE_ENV: "test",
						MAIL_AUTO_SYNC_ENABLED: "true",
						MAIL_SYNC_INTERVAL_SECONDS: 60,
					})[key as "NODE_ENV"],
			} as never,
		);
		schedulers.push(scheduler);
		scheduler.onApplicationBootstrap();
		await Bun.sleep(0);
		expect(mailCalls).toBe(1);
		expect(combinedCalls).toBe(0);
	});
	it.each([
		[undefined, 1],
		["false", 0],
	] as const)(
		"pulls provider drafts unless MAIL_DRAFT_SYNC_ENABLED is false (%s)",
		async (flag, expected) => {
			let mailCalls = 0;
			let draftCalls = 0;
			const scheduler = new LocalSyncSchedulerService(
				{
					runMailDue: async () => {
						mailCalls++;
					},
				} as never,
				{
					get: (key: string) =>
						({
							NODE_ENV: "test",
							MAIL_AUTO_SYNC_ENABLED: "true",
							MAIL_SYNC_INTERVAL_SECONDS: 60,
							MAIL_DRAFT_SYNC_ENABLED: flag,
						})[key as "NODE_ENV"],
				} as never,
				{
					pull: async () => {
						draftCalls++;
					},
				} as never,
			);
			schedulers.push(scheduler);
			scheduler.onApplicationBootstrap();
			await Bun.sleep(0);
			expect(mailCalls).toBe(1);
			expect(draftCalls).toBe(expected);
		},
	);
	it("explicitly disables automatic sync in development", async () => {
		let calls = 0;
		const scheduler = new LocalSyncSchedulerService(
			{
				runDue: async () => {
					calls++;
				},
			} as never,
			{
				get: (key: string) =>
					key === "MAIL_AUTO_SYNC_ENABLED" ? "false" : "development",
			} as never,
		);
		schedulers.push(scheduler);
		scheduler.onApplicationBootstrap();
		await Bun.sleep(0);
		expect(calls).toBe(0);
	});
	it("runs once at development startup and uses the production cadence", async () => {
		let calls = 0;
		const scheduler = schedulerFor("development", async () => {
			calls += 1;
		});

		scheduler.onApplicationBootstrap();
		await Bun.sleep(0);

		expect(calls).toBe(1);
		expect(LOCAL_SYNC_INTERVAL_MS).toBe(5 * 60_000);
	});

	it.each(["test", "production"] as const)(
		"stays disabled in %s",
		async (environment) => {
			let calls = 0;
			const scheduler = schedulerFor(environment, async () => {
				calls += 1;
			});

			scheduler.onApplicationBootstrap();
			await Bun.sleep(0);

			expect(calls).toBe(0);
		},
	);

	it("waits for an active sync during shutdown", async () => {
		let finish: () => void = () => {};
		const active = new Promise<void>((resolve) => {
			finish = resolve;
		});
		const scheduler = schedulerFor("development", () => active);

		scheduler.onApplicationBootstrap();
		let closed = false;
		const shutdown = scheduler.onApplicationShutdown().then(() => {
			closed = true;
		});
		await Bun.sleep(0);

		expect(closed).toBe(false);
		finish();
		await shutdown;
		expect(closed).toBe(true);
	});
});
