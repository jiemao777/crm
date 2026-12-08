import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { APP_AUTH } from "../agent/lib/app-auth";
import { capabilities } from "../agent/lib/capabilities";
import * as dispatch from "../agent/lib/dispatch";
import { ocrAvailable } from "../agent/lib/pdf-ocr";
import * as models from "../agent/lib/pdf-ocr-model";
import * as research from "../agent/lib/research-provider";
import * as tasks from "../agent/lib/tasks";
import * as workspace from "../agent/lib/workspace-ai";
import schedule from "../agent/schedules/dispatch";

const environment = {
	AGENT_BACKGROUND_TASKS_ENABLED: "false",
	AGENT_BRIDGE_SECRET: "fixture",
	API_URL: "http://127.0.0.1:1",
};
const previous = new Map<string, string | undefined>();

beforeEach(() => {
	for (const [key, value] of Object.entries(environment)) {
		previous.set(key, process.env[key]);
		process.env[key] = value;
	}
});

afterEach(() => {
	mock.restore();
	for (const [key, value] of previous) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

test.each([
	[true, true, true],
	[false, true, false],
	[true, false, false],
])(
	"workspace AI %p and OCR model %p give OCR availability %p with automatic tasks off",
	async (aiEnabled, hasModel, expected) => {
		spyOn(workspace, "workspaceAiEnabled").mockResolvedValue(aiEnabled);
		spyOn(models, "visionModel").mockResolvedValue(
			hasModel
				? models.legacyVisionModel({
						PDF_OCR_MODEL: "zai/fixture",
						ZAI_API_KEY: "test",
						ZAI_API_BASE_URL: environment.API_URL,
					})
				: null,
		);
		spyOn(research, "activeResearchProviderKind").mockResolvedValue(null);
		expect(await ocrAvailable()).toBe(expected);
		expect(
			(await capabilities()).find((item) => item.id === "PDF_OCR_MODEL")
				?.enabled,
		).toBe(expected);
	},
);

test("the minute schedule polls only OCR when automatic tasks are disabled", async () => {
	spyOn(workspace, "workspaceAiEnabled").mockResolvedValue(true);
	const retire = spyOn(tasks, "retireExhausted").mockResolvedValue([]);
	const claim = spyOn(tasks, "claimDue").mockResolvedValue([]);
	const background = spyOn(dispatch, "drainAll").mockResolvedValue(undefined);
	const pending: Promise<unknown>[] = [];
	await schedule.run({
		appAuth: APP_AUTH,
		waitUntil: (work) => pending.push(work),
		to: () => {
			throw new Error("Unexpected Agent session");
		},
	});
	await Promise.all(pending);
	expect(background).not.toHaveBeenCalled();
	expect(retire.mock.calls).toEqual([["ocr"]]);
	expect(claim.mock.calls).toHaveLength(1);
	expect(claim.mock.calls[0]?.[1]).toEqual({ only: ["pdf-ocr"] });
});
