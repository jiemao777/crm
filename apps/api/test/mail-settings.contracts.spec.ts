import { describe, expect, it } from "bun:test";
import {
	defaultMailPreferences,
	resolveMailPreferences,
} from "@crm/db/mail-preferences";
import {
	preferenceStore,
	savePreferencesInput,
	saveQuickTextInput,
} from "../src/mail-settings/mail-settings.contracts";

describe("mail settings input validation", () => {
	it("keeps the mail time zone personal, valid and defaulted to UTC+8", () => {
		expect(defaultMailPreferences().timeZone).toBe("Asia/Shanghai");
		expect(
			savePreferencesInput.parse({
				expectedVersion: null,
				settings: { timeZone: "America/Los_Angeles" },
			}).settings.timeZone,
		).toBe("America/Los_Angeles");
		expect(
			savePreferencesInput.safeParse({
				expectedVersion: null,
				settings: { timeZone: "Mars/Olympus" },
			}).success,
		).toBe(false);
		expect(
			savePreferencesInput.safeParse({
				mailboxAccountId: "owned-account",
				expectedVersion: 0,
				settings: { timeZone: "UTC" },
			}).success,
		).toBe(false);
		expect(
			resolveMailPreferences(
				{ timeZone: "Europe/Moscow" },
				{ timeZone: "UTC" },
				true,
			).timeZone,
		).toBe("Europe/Moscow");
		const { timeZone: _, ...legacy } = defaultMailPreferences();
		expect(
			preferenceStore.parse({ defaults: legacy, accounts: {} }).defaults
				.timeZone,
		).toBe("Asia/Shanghai");
	});
	it("allows explicit account inheritance while rejecting ambiguous or global inheritance", () => {
		const input = {
			mailboxAccountId: "owned-account",
			expectedVersion: 0,
			settings: { fontFamily: "Arial" },
			inherit: ["defaultCc", "defaultCc", "defaultTracking"],
		};
		expect(savePreferencesInput.parse(input).inherit).toEqual([
			"defaultCc",
			"defaultTracking",
		]);
		for (const invalid of [
			{ ...input, mailboxAccountId: undefined },
			{ ...input, inherit: ["fontFamily"] },
			{ ...input, settings: { defaultCc: [] } },
			{ ...input, settings: { defaultTracking: false } },
		])
			expect(savePreferencesInput.safeParse(invalid).success).toBe(false);
	});
	it("reads old JSON stores without losing existing settings and keeps old save payloads partial", () => {
		const { defaultCc, defaultBcc, defaultTracking, pasteFormat, ...legacy } =
			defaultMailPreferences();
		expect([defaultCc, defaultBcc, defaultTracking, pasteFormat]).toEqual([
			[],
			[],
			false,
			"preserve",
		]);
		const parsed = preferenceStore.parse({
			defaults: { ...legacy, fontFamily: "Arial", pageSize: 25 },
			accounts: { own: { readingMode: "list" } },
		});
		expect(parsed.defaults).toMatchObject({
			fontFamily: "Arial",
			pageSize: 25,
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "preserve",
		});
		expect(parsed.accounts.own).toEqual({ readingMode: "list" });
		expect(
			savePreferencesInput.parse({
				expectedVersion: null,
				settings: { fontFamily: "Arial" },
			}).settings,
		).toEqual({ fontFamily: "Arial" });
	});
	it("normalizes personal default addresses and retains explicit empty, false overrides", () => {
		expect(
			savePreferencesInput.parse({
				expectedVersion: 0,
				settings: {
					defaultCc: [" Sales@Example.Test ", "sales@example.test"],
					defaultBcc: [" ARCHIVE@EXAMPLE.TEST ", "archive@example.test"],
					defaultTracking: true,
					pasteFormat: "ask",
				},
			}).settings,
		).toEqual({
			defaultCc: ["sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
		expect(
			savePreferencesInput.parse({
				expectedVersion: 0,
				settings: {
					defaultCc: [],
					defaultBcc: [],
					defaultTracking: false,
					pasteFormat: "plain",
				},
			}).settings,
		).toEqual({
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "plain",
		});
	});
	it("rejects invalid default recipient groups and unsupported paste or tracking values", () => {
		for (const settings of [
			{ defaultCc: [" "] },
			{ defaultBcc: ["not-an-email"] },
			{ defaultCc: ["Sales <sales@example.test>"] },
			{ defaultBcc: ["first@example.test\r\nBcc: injected@example.test"] },
			{
				defaultCc: Array.from(
					{ length: 51 },
					(_, i) => `recipient${i}@example.test`,
				),
			},
			{
				defaultBcc: Array.from(
					{ length: 51 },
					(_, i) => `recipient${i}@example.test`,
				),
			},
			{ defaultTracking: "false" },
			{ pasteFormat: "html" },
		])
			expect(
				savePreferencesInput.safeParse({ expectedVersion: null, settings })
					.success,
			).toBe(false);
		expect(
			savePreferencesInput.parse({
				expectedVersion: null,
				settings: {
					defaultCc: Array.from(
						{ length: 50 },
						(_, i) => `recipient${i}@example.test`,
					),
				},
			}).settings.defaultCc,
		).toHaveLength(50);
	});
	it("accepts partial preferences but rejects values outside supported formatting and sending limits", () => {
		expect(
			savePreferencesInput.parse({
				expectedVersion: null,
				settings: {
					fontFamily: "Calibri",
					fontSize: 16,
					fontColor: "#0A6AFF",
					sendDelaySeconds: 120,
					bulkIntervalSeconds: 30,
				},
			}).settings.fontFamily,
		).toBe("Calibri");
		for (const settings of [
			{ fontSize: 17 },
			{ fontColor: "red" },
			{ fontFamily: "Custom" },
			{ sendDelaySeconds: 15 },
			{ bulkIntervalSeconds: 29 },
			{ bulkIntervalSeconds: 1801 },
			{ bulkIntervalSeconds: 30.5 },
			{ anotherUserId: "foreign" },
		])
			expect(
				savePreferencesInput.safeParse({ expectedVersion: null, settings })
					.success,
			).toBe(false);
	});
	it("requires explicit optimistic versions, bounded scope and named quick texts", () => {
		expect(savePreferencesInput.safeParse({ settings: {} }).success).toBe(
			false,
		);
		expect(
			saveQuickTextInput.safeParse({
				expectedVersion: null,
				name: "  ",
				content: "body",
			}).success,
		).toBe(false);
		expect(
			saveQuickTextInput.safeParse({
				expectedVersion: null,
				name: "quote",
				content: "a".repeat(20001),
			}).success,
		).toBe(false);
		expect(
			saveQuickTextInput.parse({
				expectedVersion: null,
				name: " quote ",
				content: "text",
			}),
		).toMatchObject({ name: "quote", mailboxAccountId: null });
	});
});
