import { expect, test } from "bun:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CustomerFollowTaskBatchService } from "../src/companies/customer-follow-task-batch.service";
import { CustomerFollowTaskReconcileService } from "../src/companies/customer-follow-task-reconcile.service";
import { CustomerFollowTaskRunnerService } from "../src/companies/customer-follow-task-runner.service";
import { DATABASE } from "../src/database/database.constants";

test("Nest bootstrap starts follow task processing and close waits for its active work", async () => {
	let scanned = 0;
	let reconciled = 0;
	let generated = 0;
	let finish = () => {};
	let started = () => {};
	const processing = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const entered = new Promise<void>((resolve) => {
		started = resolve;
	});
	@Module({
		providers: [
			CustomerFollowTaskRunnerService,
			{
				provide: DATABASE,
				useValue: {
					customerFollowTask: {
						findMany: async () => {
							scanned++;
							return [{ id: "isolated-task" }];
						},
					},
				},
			},
			{
				provide: CustomerFollowTaskBatchService,
				useValue: {
					generatePage: async () => {
						generated++;
						return { results: [], nextCursor: null };
					},
				},
			},
			{
				provide: CustomerFollowTaskReconcileService,
				useValue: {
					reconcile: async () => {
						reconciled++;
						started();
						await processing;
					},
				},
			},
		],
	})
	class LifecycleModule {}
	const app = await NestFactory.createApplicationContext(LifecycleModule, {
		logger: false,
	});
	let closed = false;
	try {
		await entered;
		expect(scanned).toBe(1);
		expect(reconciled).toBe(1);
		const runner = app.get(CustomerFollowTaskRunnerService);
		const closing = app.close().then(() => {
			closed = true;
		});
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(closed).toBe(false);
		await runner.tick();
		expect(scanned).toBe(1);
		finish();
		await closing;
		expect(closed).toBe(true);
		await runner.tick();
		expect(scanned).toBe(1);
		expect(generated).toBe(0);
	} finally {
		finish();
		if (!closed) await app.close();
	}
}, 5000);
