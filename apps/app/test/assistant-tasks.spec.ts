import { describe, expect, it } from "bun:test";
import { toTranscript } from "../lib/agent-transcript";
import {
	ASSISTANT_FILE_LIMIT,
	assistantFileError,
	assistantTasks,
} from "../lib/assistant-tasks";

describe("assistant sidebar", () => {
	it("offers all eight tasks in each supported language without changing their identities", () => {
		const zh = assistantTasks("zh");
		expect(zh).toHaveLength(8);
		for (const language of ["en", "zh-Hant"] as const) {
			expect(assistantTasks(language).map((task) => task.id)).toEqual(
				zh.map((task) => task.id),
			);
			expect(
				assistantTasks(language).every((task) => Boolean(task.label)),
			).toBe(true);
		}
		expect(zh.find((task) => task.id === "mail")?.prompt).toContain("不发送");
		expect(zh.find((task) => task.id === "customer")?.prompt).toContain(
			"确认后",
		);
	});
	it("limits aggregate attachments and rejects unsupported types", () => {
		const file = { size: 10, type: "text/plain" };
		expect(assistantFileError([file])).toBeNull();
		expect(assistantFileError(Array(6).fill(file))).toBe("count");
		expect(
			assistantFileError([{ ...file, size: ASSISTANT_FILE_LIMIT }, file]),
		).toBe("size");
		expect(
			assistantFileError([{ ...file, type: "application/x-msdownload" }]),
		).toBe("type");
	});
	it("keeps received file metadata in the transcript without exposing embedded bytes", () => {
		const result = toTranscript([
			{
				id: "test",
				role: "user",
				parts: [
					{
						type: "file",
						filename: "notes.txt",
						mediaType: "text/plain",
						url: "data:text/plain;base64,c2VjcmV0",
					},
				],
			},
		]);
		expect(result[0]?.items[0]).toEqual({
			kind: "file",
			id: "test:0",
			filename: "notes.txt",
			mediaType: "text/plain",
		});
		expect(JSON.stringify(result)).not.toContain("base64");
	});
});
