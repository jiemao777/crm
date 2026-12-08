import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import * as settings from "@crm/db/settings";
import { APP_AUTH } from "../agent/lib/app-auth";
import { capabilities } from "../agent/lib/capabilities";
import * as dispatch from "../agent/lib/dispatch";
import * as local from "../agent/lib/local-recognition";
import * as layout from "../agent/lib/pdf-layout";
import { pageRecognizer, ocrAvailable } from "../agent/lib/pdf-ocr";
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
	spyOn(settings, "readPdfOcrMode").mockResolvedValue("cloud");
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

test("local mode keeps documents local when recognition is unavailable", async () => {
	spyOn(settings, "readPdfOcrMode").mockResolvedValue("local");
	spyOn(local, "recognitionModel").mockReturnValue(null);
	const cloud = spyOn(models, "visionModel");
	expect(await pageRecognizer()).toBeNull();
	expect(cloud).not.toHaveBeenCalled();
});
test("automatic mode selects local recognition when both models are available", async () => {
	spyOn(settings, "readPdfOcrMode").mockResolvedValue("auto");
	spyOn(local, "recognitionModel").mockResolvedValue(
		{} as NonNullable<Awaited<ReturnType<typeof local.recognitionModel>>>,
	);
	spyOn(layout, "layoutModel").mockResolvedValue(
		{} as NonNullable<Awaited<ReturnType<typeof layout.layoutModel>>>,
	);
	const cloud = spyOn(models, "visionModel");
	expect(await pageRecognizer()).toBe(local.recognizeLocalPage);
	expect(cloud).not.toHaveBeenCalled();
});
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
