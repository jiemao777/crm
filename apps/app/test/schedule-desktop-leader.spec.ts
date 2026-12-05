import { expect, test } from "bun:test";
import { createScheduleDesktopLeader } from "../lib/schedule-desktop-leader";

test("desktop leader waits for acquisition and releases on last unsubscribe", async () => {
	let enter: () => Promise<void> = async () => {};
	let signal: AbortSignal | undefined;
	let completed = false;
	const leader = createScheduleDesktopLeader(async (value, hold) => {
		signal = value;
		enter = hold;
		await new Promise<void>((resolve) => {
			enter = async () => {
				await hold();
				completed = true;
				resolve();
			};
		});
	});
	const stop = leader.subscribe(() => {});
	expect(leader.getSnapshot()).toBe(false);
	const held = enter();
	expect(leader.getSnapshot()).toBe(true);
	stop();
	await held;
	expect(signal?.aborted).toBe(true);
	expect(completed).toBe(true);
	expect(leader.getSnapshot()).toBe(false);
});

test("queued leader never activates after unsubscribe", async () => {
	let enter: () => Promise<void> = async () => {};
	const leader = createScheduleDesktopLeader(async (_signal, hold) => {
		enter = hold;
	});
	const stop = leader.subscribe(() => {});
	stop();
	await enter();
	expect(leader.getSnapshot()).toBe(false);
});
