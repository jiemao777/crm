import { afterEach, describe, expect, it } from "bun:test";
import { backgroundTasksEnabled } from "../agent/lib/background-tasks";

const original = process.env.AGENT_BACKGROUND_TASKS_ENABLED;

afterEach(() => {
	if (original === undefined) delete process.env.AGENT_BACKGROUND_TASKS_ENABLED;
	else process.env.AGENT_BACKGROUND_TASKS_ENABLED = original;
});

describe("background task deployment policy", () => {
	it("preserves existing behavior when unset", () => {
		delete process.env.AGENT_BACKGROUND_TASKS_ENABLED;
		expect(backgroundTasksEnabled()).toBe(true);
	});

	it("pauses queued processing when explicitly disabled", () => {
		process.env.AGENT_BACKGROUND_TASKS_ENABLED = "false";
		expect(backgroundTasksEnabled()).toBe(false);
	});

	it("reads the runtime policy on each call", () => {
		process.env.AGENT_BACKGROUND_TASKS_ENABLED = "false";
		expect(backgroundTasksEnabled()).toBe(false);
		process.env.AGENT_BACKGROUND_TASKS_ENABLED = "true";
		expect(backgroundTasksEnabled()).toBe(true);
	});
});
