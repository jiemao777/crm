import { describe, expect, test } from "bun:test";
import {
	DESKTOP_NEW_MAIL_DEFAULT_ON_SINCE,
	defaultMailPreferences,
	desktopNewMailEnabled,
	resolveMailPreferences,
} from "@crm/db/mail-preferences";
import {
	preferenceStore,
	savePreferencesInput,
} from "../src/mail-settings/mail-settings.contracts";

describe("personal desktop notification preferences", () => {
	test("legacy stores enable only the new mail desktop notice by default", () => {
		const defaults = defaultMailPreferences();
		const {
			desktopNewMailNotifications,
			desktopPendingMailNotifications,
			desktopSendFailureNotifications,
			...legacy
		} = defaults;
		const stored = preferenceStore.parse({ defaults: legacy, accounts: {} });
		expect(stored.defaults.newMailNotifications).toBe(true);
		expect(stored.defaults.desktopNewMailNotifications).toBe(true);
		expect(stored.defaults.desktopPendingMailNotifications).toBe(false);
		expect(stored.defaults.desktopSendFailureNotifications).toBe(false);
	});

	test("earlier saved defaults turn on once and later choices are kept", () => {
		const since = DESKTOP_NEW_MAIL_DEFAULT_ON_SINCE.getTime();
		expect(desktopNewMailEnabled(undefined, undefined)).toBe(true);
		expect(desktopNewMailEnabled(false, new Date(since - 1))).toBe(true);
		expect(desktopNewMailEnabled(false, new Date(since))).toBe(false);
		expect(desktopNewMailEnabled(true, new Date(since))).toBe(true);
	});

	test("mailbox overrides cannot change personal desktop preferences", () => {
		const values = resolveMailPreferences(
			{ desktopNewMailNotifications: true, newMailNotifications: false },
			{
				desktopNewMailNotifications: false,
				desktopSendFailureNotifications: true,
			},
			true,
		);
		expect(values.desktopNewMailNotifications).toBe(true);
		expect(values.desktopSendFailureNotifications).toBe(false);
		expect(values.newMailNotifications).toBe(false);
	});

	test("each independent switch is writable only in personal scope", () => {
		for (const key of [
			"desktopNewMailNotifications",
			"desktopPendingMailNotifications",
			"desktopSendFailureNotifications",
		]) {
			const input = { expectedVersion: null, settings: { [key]: true } };
			expect(savePreferencesInput.safeParse(input).success).toBe(true);
			expect(
				savePreferencesInput.safeParse({ ...input, mailboxAccountId: "owned" })
					.success,
			).toBe(false);
		}
	});
});
