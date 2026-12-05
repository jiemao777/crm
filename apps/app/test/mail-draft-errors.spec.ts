import { describe, expect, test } from "bun:test";
import { type DICT, type Language, translate } from "@/lib/i18n-core";
import { draftErrorMessage } from "@/lib/mail-draft-errors";

const serverMessages = [
	"This draft has changed. Your local edits have not been saved. Reopen the latest draft before editing it again.",
	"This draft has changed and was not deleted.",
	"This draft has changed and was not sent. Reopen the latest draft before sending.",
	"The draft attachments changed. Reopen the latest draft before sending or deleting it.",
	"This rich-text draft requires the current editor. Reopen it before editing.",
	"The rich-text draft derivatives changed. Reopen and save it before sending.",
	"This draft is already being sent.",
	"A sending or sent draft cannot be changed.",
];

const translator = (language: Language) => (key: keyof typeof DICT) =>
	translate(language, key);

describe("draftErrorMessage", () => {
	test("localizes every known draft service message in Simplified and Traditional Chinese", () => {
		for (const message of serverMessages) {
			const simplified = draftErrorMessage(
				new Error(message),
				translator("zh"),
			);
			const traditional = draftErrorMessage(
				new Error(message),
				translator("zh-Hant"),
			);
			expect(simplified).not.toBe(message);
			expect(traditional).not.toBe(message);
			expect(traditional).not.toBe(simplified);
			expect(/[A-Za-z]/.test(simplified)).toBe(false);
			expect(/[A-Za-z]/.test(traditional)).toBe(false);
		}
	});

	test("keeps the server wording in English", () => {
		for (const message of serverMessages)
			expect(draftErrorMessage(new Error(message), translator("en"))).toBe(
				message,
			);
	});

	test("leaves unknown server messages literal", () => {
		for (const language of ["zh", "zh-Hant", "en"] as const) {
			expect(
				draftErrorMessage(new Error("Draft not found."), translator(language)),
			).toBe("Draft not found.");
			expect(draftErrorMessage("plain failure", translator(language))).toBe(
				"plain failure",
			);
			expect(
				draftErrorMessage(new Error("toString"), translator(language)),
			).toBe("toString");
		}
	});

	test("matches the messages the draft service throws", async () => {
		const source = await Bun.file(
			new URL("../../api/src/google/email-draft.service.ts", import.meta.url),
		).text();
		for (const message of serverMessages)
			expect(source).toContain(JSON.stringify(message));
	});
});
