import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { CustomerScheduleReminderGenerationService } from "../src/companies/customer-schedule-reminder-generation.service";
import { CustomerScheduleReminderRunnerService } from "../src/companies/customer-schedule-reminder-runner.service";

function runnerFixture(
	rows: string[],
	generate: (
		id: string,
	) => Promise<{ created: number; checkedAt: Date | null }>,
) {
	let reads = 0;
	const cursors: Array<string | undefined> = [];
	const database = new Proxy(db, {
		get(target, key) {
			if (key !== "customerSchedule") return Reflect.get(target, key);
			return new Proxy(target.customerSchedule, {
				get(schedule, operation) {
					if (operation !== "findMany") return Reflect.get(schedule, operation);
					return async (input: { where: { id?: { gt: string } } }) => {
						reads++;
						const cursor = input.where.id?.gt;
						cursors.push(cursor);
						return rows
							.filter((id) => !cursor || id > cursor)
							.slice(0, 20)
							.map((id) => ({ id }));
					};
				},
			});
		},
	});
	const generation = new Proxy(
		new CustomerScheduleReminderGenerationService(database),
		{
			get(target, key) {
				return key === "generate" ? generate : Reflect.get(target, key);
			},
		},
	);
	return {
		runner: new CustomerScheduleReminderRunnerService(database, generation),
		reads: () => reads,
		cursors,
	};
}

test("reminder scanning does not overlap and shutdown drains the current generation", async () => {
	let release = () => {};
	let started = () => {};
	const entered = new Promise<void>((resolve) => {
		started = resolve;
	});
	const blocked = new Promise<void>((resolve) => {
		release = resolve;
	});
	const calls: string[] = [];
	const fixture = runnerFixture(["a", "b"], async (id) => {
		calls.push(id);
		started();
		await blocked;
		return { created: 1, checkedAt: new Date() };
	});
	const scan = fixture.runner.tick();
	await entered;
	await fixture.runner.tick();
	expect(fixture.reads()).toBe(1);
	expect(calls).toEqual(["a"]);
	let stopped = false;
	const shutdown = fixture.runner.onApplicationShutdown().then(() => {
		stopped = true;
	});
	await Promise.resolve();
	expect(stopped).toBe(false);
	release();
	await Promise.all([scan, shutdown]);
	expect(stopped).toBe(true);
	expect(calls).toEqual(["a"]);
	await fixture.runner.tick();
	expect(fixture.reads()).toBe(1);
});

test("a failed reminder does not block later rows or recovery on the next cycle", async () => {
	const rows = Array.from({ length: 21 }, (_, index) =>
		String(index).padStart(2, "0"),
	);
	const calls: string[] = [];
	let fail = true;
	const fixture = runnerFixture(rows, async (id) => {
		calls.push(id);
		if (id === "00" && fail)
			throw new Error("Injected reminder runner failure");
		return { created: 0, checkedAt: null };
	});
	try {
		await fixture.runner.tick();
		expect(calls).toEqual(rows.slice(0, 20));
		await fixture.runner.tick();
		expect(calls).toEqual(rows);
		expect(fixture.cursors).toEqual([undefined, "19"]);
		fail = false;
		await fixture.runner.tick();
		expect(calls.slice(21)).toEqual(rows.slice(0, 20));
		expect(fixture.cursors.at(-1)).toBeUndefined();
	} finally {
		await fixture.runner.onApplicationShutdown();
	}
});
