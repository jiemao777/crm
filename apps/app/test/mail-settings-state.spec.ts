import { describe, expect, it } from "bun:test";
import {
	currentMailSettings,
	mailSettingsAccessDenied,
	mailSettingsQueryKey,
	parseDefaultRecipients,
	resolveMailSettingsAccess,
} from "../app/(app)/[slug]/settings/mail/mail-settings-state";

const ready = { isError: false, isFetching: false, isFetchedAfterMount: true };
const preferences = {
	mailboxAccountId: null,
	defaultCc: ["private@example.test"],
};
const options = { accounts: [{ id: "owned-account" }] };
const state = {
	userId: "member-a",
	canRead: true,
	accessDenied: false,
	accountId: undefined,
	preferences: ready,
	options: ready,
};

describe("mail settings current sources and recipient validation", () => {
	it("keeps the tRPC key shape and isolates identity without changing input", () => {
		const input = { mailboxAccountId: "owned-account" };
		const key = mailSettingsQueryKey(
			[["mailSettings", "preferences"], { input, type: "query" }],
			"member-a",
		);
		expect(key).toHaveLength(2);
		expect(key[0]).toEqual(["mailSettings", "preferences"]);
		expect(key[1].input).toEqual(input);
		expect(key[1].type).toBe("query");
		expect(key[1].settingsViewerId).toBe("member-a");
		expect(mailSettingsQueryKey(key, "member-b")).not.toEqual(key);
	});

	it("hides cache when either query fails or identity and current access are absent", () => {
		expect(currentMailSettings(state, preferences, options)).toEqual({
			preferences,
			options,
		});
		for (const change of [
			{ userId: "" },
			{ canRead: false },
			{ accessDenied: true },
			{ preferences: { ...ready, isError: true } },
			{ options: { ...ready, isError: true } },
			{ preferences: { ...ready, isFetchedAfterMount: false } },
			{ options: { ...ready, isFetchedAfterMount: false } },
		])
			expect(
				currentMailSettings({ ...state, ...change }, preferences, options),
			).toBeUndefined();
		expect(currentMailSettings(state, undefined, options)).toBeUndefined();
		expect(currentMailSettings(state, preferences, undefined)).toBeUndefined();
	});

	it("requires matching current scope and a currently owned account", () => {
		const scoped = { ...preferences, mailboxAccountId: "owned-account" };
		expect(
			currentMailSettings(
				{ ...state, accountId: "owned-account" },
				scoped,
				options,
			),
		).toBeDefined();
		expect(
			currentMailSettings(
				{ ...state, accountId: "owned-account" },
				preferences,
				options,
			),
		).toBeUndefined();
		expect(currentMailSettings(state, scoped, options)).toBeUndefined();
		expect(
			currentMailSettings({ ...state, accountId: "owned-account" }, scoped, {
				accounts: [],
			}),
		).toBeUndefined();
	});

	it("preserves valid source data during ordinary background refresh", () => {
		expect(
			currentMailSettings(
				{ ...state, options: { ...ready, isFetching: true } },
				preferences,
				options,
			),
		).toBeDefined();
		expect(
			currentMailSettings(
				{ ...state, preferences: { ...ready, isFetching: true } },
				preferences,
				options,
			),
		).toBeDefined();
	});

	it("parses separators and display names, lowercases and deduplicates addresses", () => {
		const parsed = parseDefaultRecipients(
			'"Sales, North" <SALES@Example.test>;sales@example.test\nother@example.test',
		);
		expect(parsed.emails).toEqual(["sales@example.test", "other@example.test"]);
		expect(parsed.invalid).toEqual([]);
		expect(parsed.valid).toBe(true);
		expect(parseDefaultRecipients("").emails).toEqual([]);
		expect(parseDefaultRecipients("").valid).toBe(true);
	});

	it("rejects malformed and quoted input using the API email validation rules", () => {
		for (const value of [
			"not-an-address",
			"broken..local@example.test",
			'"open <valid@example.test>',
			"valid@example.test\rBcc: other@example.test",
		])
			expect(parseDefaultRecipients(value).valid).toBe(false);
		expect(
			parseDefaultRecipients(`${"x".repeat(321)}@example.test`).valid,
		).toBe(false);
	});

	it("allows 50 unique addresses and rejects the 51st in either group", () => {
		const addresses = Array.from(
			{ length: 50 },
			(_, index) => `person${index}@example.test`,
		);
		expect(parseDefaultRecipients(addresses.join(";")).valid).toBe(true);
		expect(
			parseDefaultRecipients([...addresses, addresses[0]].join(";")).valid,
		).toBe(true);
		const overflow = parseDefaultRecipients(
			[...addresses, "extra@example.test"].join("\n"),
		);
		expect(overflow.valid).toBe(false);
		expect(overflow.exceedsLimit).toBe(true);
	});

	it("distinguishes authorization rejection from ordinary business and query errors", () => {
		for (const error of [
			{ data: { code: "FORBIDDEN" } },
			{ data: { code: "UNAUTHORIZED" } },
			{ status: 401 },
			{ status: 403 },
		])
			expect(mailSettingsAccessDenied(error)).toBe(true);
		for (const error of [
			undefined,
			{ data: { code: "BAD_REQUEST" } },
			{ data: { code: "CONFLICT" } },
			{ status: 500 },
		])
			expect(mailSettingsAccessDenied(error)).toBe(false);
	});

	it("stays in checking state during SSR and before mount refetch instead of flashing access denied", () => {
		expect(
			resolveMailSettingsAccess(
				{
					isPending: false,
					isError: false,
					isFetching: false,
					isFetchedAfterMount: false,
				},
				"member-a",
				true,
				true,
			),
		).toEqual({ status: "checking" });
		expect(
			resolveMailSettingsAccess(
				{
					isPending: true,
					isError: false,
					isFetching: true,
					isFetchedAfterMount: false,
				},
				undefined,
				false,
				false,
			),
		).toEqual({ status: "checking" });
		expect(
			resolveMailSettingsAccess(
				{
					isPending: false,
					isError: true,
					isFetching: true,
					isFetchedAfterMount: false,
				},
				"member-a",
				true,
				true,
			),
		).toEqual({ status: "checking" });
	});

	it("separates query errors, real permission denial, and ready access states", () => {
		expect(
			resolveMailSettingsAccess(
				{
					isPending: false,
					isError: true,
					isFetching: false,
					isFetchedAfterMount: true,
				},
				"member-a",
				true,
				true,
			),
		).toEqual({ status: "error" });
		expect(
			resolveMailSettingsAccess(
				{
					isPending: false,
					isError: false,
					isFetching: false,
					isFetchedAfterMount: true,
				},
				"member-a",
				false,
				false,
			),
		).toEqual({ status: "denied" });
		expect(
			resolveMailSettingsAccess(
				{
					isPending: false,
					isError: false,
					isFetching: false,
					isFetchedAfterMount: true,
				},
				"",
				true,
				true,
			),
		).toEqual({ status: "denied" });
		expect(
			resolveMailSettingsAccess(
				{
					isPending: false,
					isError: false,
					isFetching: false,
					isFetchedAfterMount: true,
				},
				"member-a",
				true,
				true,
			),
		).toEqual({
			status: "ready",
			userId: "member-a",
			canRead: true,
			canWrite: true,
		});
		expect(
			resolveMailSettingsAccess(
				{
					isPending: false,
					isError: false,
					isFetching: true,
					isFetchedAfterMount: true,
				},
				"member-a",
				true,
				true,
			),
		).toEqual({
			status: "ready",
			userId: "member-a",
			canRead: true,
			canWrite: false,
		});
	});
});
