import { expect, test } from "bun:test";
import {
	customerPoolRuleSaveInput,
	customerPoolRuleTarget,
	customerPoolRuleToggleInput,
} from "../src/companies/customer-pool-rules.contracts";

const rule = {
	mode: "create",
	name: " 移入规则 ",
	enabled: false,
	target: { kind: "GROUP", groupId: null },
	condition: { kind: "NO_CONTACT", days: 20 },
	startsAt: "2026-10-09T08:00:00+08:00",
};

test("pool rule targets retain unset values separately from stable configuration identities", () => {
	for (const target of [
		{ kind: "GROUP", groupId: null },
		{ kind: "GROUP", groupId: " group-1 " },
		{ kind: "STAGE", stageId: null },
		{ kind: "STAGE", stageId: "stage-1" },
		{ kind: "SEGMENT", segmentId: "segment-1" },
	])
		expect(customerPoolRuleTarget.safeParse(target).success).toBe(true);
	for (const target of [
		{ kind: "GROUP" },
		{ kind: "SEGMENT", segmentId: null },
		{ kind: "GROUP", groupId: "普通", name: "普通" },
		{ kind: "STAGE", stageId: "" },
		{ kind: "ALL" },
	])
		expect(customerPoolRuleTarget.safeParse(target).success).toBe(false);
	expect(
		customerPoolRuleTarget.parse({ kind: "GROUP", groupId: " group-1 " }),
	).toEqual({ kind: "GROUP", groupId: "group-1" });
});

test("pool rules require explicit enabled state, timezone-bearing start time and positive contact interval", () => {
	expect(customerPoolRuleSaveInput.parse(rule).name).toBe("移入规则");
	for (const input of [
		{ ...rule, enabled: undefined },
		{ ...rule, startsAt: "2026-10-09T08:00:00" },
		{ ...rule, startsAt: "invalid" },
		{ ...rule, condition: { kind: "NO_CONTACT", days: 0 } },
		{ ...rule, condition: { kind: "NO_CONTACT", days: 1.5 } },
		{ ...rule, condition: { kind: "NO_CONTACT", days: 2147483648 } },
		{ ...rule, bypassWhitelist: true },
	])
		expect(customerPoolRuleSaveInput.safeParse(input).success).toBe(false);
});

test("editing or enabling a pool rule requires the current version and rejects execution overrides", () => {
	expect(
		customerPoolRuleSaveInput.safeParse({
			...rule,
			mode: "update",
			id: "rule-1",
			version: 1,
		}).success,
	).toBe(true);
	expect(
		customerPoolRuleSaveInput.safeParse({
			...rule,
			mode: "update",
			id: "rule-1",
		}).success,
	).toBe(false);
	expect(
		customerPoolRuleToggleInput.safeParse({
			id: "rule-1",
			version: 2,
			enabled: true,
		}).success,
	).toBe(true);
	expect(
		customerPoolRuleToggleInput.safeParse({ id: "rule-1", enabled: true })
			.success,
	).toBe(false);
	expect(
		customerPoolRuleToggleInput.safeParse({
			id: "rule-1",
			version: 2,
			enabled: true,
			ignorePermissions: true,
		}).success,
	).toBe(false);
});
