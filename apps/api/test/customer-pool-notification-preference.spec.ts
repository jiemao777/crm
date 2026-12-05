import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { resolveMailPreferences } from "@crm/db/mail-preferences";
import { deliverCustomerPoolNotification } from "../src/companies/customer-pool-notification-delivery";
import { customerPoolEmailNotificationsEnabled } from "../src/companies/customer-pool-notification-preference";
import {
	preferenceStore,
	savePreferencesInput,
} from "../src/mail-settings/mail-settings.contracts";

test("pool mail preferences preserve legacy behavior and cannot be overridden per account", () => {
	expect(resolveMailPreferences().customerPoolEmailNotifications).toBe(true);
	expect(
		resolveMailPreferences(
			{ customerPoolEmailNotifications: false },
			{ customerPoolEmailNotifications: true },
			true,
		).customerPoolEmailNotifications,
	).toBe(false);
	expect(
		savePreferencesInput.safeParse({
			expectedVersion: null,
			settings: { customerPoolEmailNotifications: false },
		}).success,
	).toBe(true);
	expect(
		savePreferencesInput.safeParse({
			expectedVersion: null,
			mailboxAccountId: "account",
			settings: { customerPoolEmailNotifications: false },
		}).success,
	).toBe(false);
	const { customerPoolEmailNotifications, ...legacy } =
		resolveMailPreferences();
	expect(customerPoolEmailNotifications).toBe(true);
	expect(
		preferenceStore.parse({ defaults: legacy, accounts: {} }).defaults
			.customerPoolEmailNotifications,
	).toBe(true);
});

test("pool mail eligibility uses only the recipient personal preference and fails closed on malformed JSON", async () => {
	for (const [settings, expected] of [
		[null, true],
		[
			{
				defaults: {},
				accounts: { mailbox: { customerPoolEmailNotifications: false } },
			},
			true,
		],
		[{ defaults: { customerPoolEmailNotifications: false } }, false],
		[{ defaults: { customerPoolEmailNotifications: true } }, true],
		[{ defaults: { customerPoolEmailNotifications: "false" } }, false],
		[{}, false],
	] as const) {
		const db = {
			mailPreference: {
				findUnique: async (input: unknown) => {
					expect(input).toEqual({
						where: { userId: "recipient" },
						select: { settings: true },
					});
					return settings === null ? null : { settings };
				},
			},
		} as unknown as Db;
		expect(await customerPoolEmailNotificationsEnabled(db, "recipient")).toBe(
			expected,
		);
	}
});

test("a queued reminder is canceled before transport when its recipient turns pool email off", async () => {
	let sends = 0;
	let cancellations = 0;
	const tx = {
		mailPreference: {
			findUnique: async () => ({
				settings: { defaults: { customerPoolEmailNotifications: false } },
			}),
		},
		customerPoolNotification: {
			findUnique: async () => ({
				id: "queued",
				status: "PENDING",
				recipientId: "recipient",
				version: 2,
			}),
			updateMany: async (input: { data: { status: string } }) => {
				expect(input.data.status).toBe("CANCELLED");
				cancellations++;
				return { count: 1 };
			},
		},
		accessAudit: { create: async () => ({}) },
	};
	const db = {
		$transaction: async (operation: (client: unknown) => Promise<unknown>) =>
			operation(tx),
	} as unknown as Db;
	expect(
		await deliverCustomerPoolNotification(
			db,
			"queued",
			{
				CUSTOMER_NOTIFICATION_SMTP_HOST: "smtp.example.test",
				CUSTOMER_NOTIFICATION_FROM: "system@example.test",
			},
			async () => {
				sends++;
				return { accepted: true };
			},
		),
	).toEqual({ status: "SKIPPED" });
	expect(sends).toBe(0);
	expect(cancellations).toBe(1);
});
