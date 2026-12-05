import { expect, test } from "bun:test";
import {
	customerPoolClaimInput,
	customerPoolClaimLimitSaveInput,
	customerPoolReasonSaveInput,
	customerPoolReleaseInput,
	customerPoolSettingsSaveInput,
} from "../src/companies/customer-pool.contracts";

test("pool reasons enforce the observed 50 character limit and edit versions", () => {
	expect(
		customerPoolReasonSaveInput.parse({
			mode: "create",
			name: ` ${"原".repeat(50)} `,
		}).name,
	).toHaveLength(50);
	for (const input of [
		{ mode: "create", name: " " },
		{ mode: "create", name: "原".repeat(51) },
		{ mode: "update", id: "reason", name: "原因" },
		{ mode: "create", name: "原因", userId: "other" },
	])
		expect(customerPoolReasonSaveInput.safeParse(input).success).toBe(false);
});

test("pool member limits accept four observed periods and reject invalid or duplicate targets", () => {
	for (const period of ["DAY", "WEEK", "MONTH", "YEAR"] as const)
		expect(
			customerPoolClaimLimitSaveInput.parse({
				mode: "create",
				userIds: ["member"],
				quantity: 1,
				period,
			}).period,
		).toBe(period);
	for (const input of [
		{ userIds: [] },
		{ userIds: ["member", " member "] },
		{ quantity: 0 },
		{ quantity: -1 },
		{ quantity: 1.5 },
		{ quantity: "1" },
		{ period: "ROLLING_7_DAYS" },
		{ actorId: "other" },
	])
		expect(
			customerPoolClaimLimitSaveInput.safeParse({
				mode: "create",
				userIds: ["member"],
				quantity: 1,
				period: "DAY",
				...input,
			}).success,
		).toBe(false);
});

test("pool settings require explicit choices, a real timezone and coherent enabled cooldown", () => {
	const settings = {
		version: null,
		cooldownEnabled: false,
		cooldownDays: null,
		showHistoricalDealsAfterClaim: false,
		showContactsInPool: true,
		releaseReasonRequired: true,
		notificationLeadDays: null,
		hideDisabledWhitelistMembers: true,
		timezone: "Asia/Shanghai",
	};
	expect(customerPoolSettingsSaveInput.parse(settings)).toEqual(settings);
	for (const notificationLeadDays of [1, 30])
		expect(
			customerPoolSettingsSaveInput.safeParse({
				...settings,
				notificationLeadDays,
			}).success,
		).toBe(true);
	for (const patch of [
		{ cooldownEnabled: true },
		{ cooldownDays: 0 },
		{ timezone: "Invalid/Zone" },
		{ notificationLeadDays: -1 },
		{ notificationLeadDays: 0 },
		{ notificationLeadDays: 31 },
		{ showContactsInPool: undefined },
		{ version: 0 },
	])
		expect(
			customerPoolSettingsSaveInput.safeParse({ ...settings, ...patch })
				.success,
		).toBe(false);
});

test("pool transitions accept stable customer identity and reject caller-supplied ownership or permission overrides", () => {
	const request = {
		companyId: "company",
		version: 1,
		requestId: "afca9a67-85e0-4209-83e0-50f132828924",
	};
	expect(customerPoolClaimInput.parse(request)).toEqual(request);
	expect(
		customerPoolReleaseInput.parse({ ...request, reasonId: null }).reasonId,
	).toBeNull();
	for (const patch of [
		{ ownerId: "other" },
		{ actorId: "other" },
		{ ignoreLimit: true },
		{ settingsVersion: 1 },
		{ version: 0 },
		{ requestId: "same" },
	])
		expect(
			customerPoolClaimInput.safeParse({ ...request, ...patch }).success,
		).toBe(false);
	expect(customerPoolReleaseInput.safeParse(request).success).toBe(false);
});
