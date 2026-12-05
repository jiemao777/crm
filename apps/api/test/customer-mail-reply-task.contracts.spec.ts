import { describe, expect, test } from "bun:test";
import { customerMailReplyTaskRuleSaveInput } from "@crm/db/customer-mail-reply-task-contracts";

const input = {
	mode: "create",
	taskType: "REPLY_EMAIL",
	name: "Mail reply task",
	description: "",
	enabled: false,
	executors: { mode: "MEMBER", memberIds: ["owned-member"] },
	target: {
		mode: "AND",
		conditions: [{ field: "customerStarRating", operator: "eq", value: "5" }],
	},
	effectiveTime: {
		timeZone: "Asia/Shanghai",
		weekdays: [1, 2, 3, 4, 5, 6, 7],
		start: "00:00",
		end: "23:59",
	},
	deadline: { hours: 12, minutes: 0 },
	reminderMinutes: 30,
};

describe("mail reply task rule boundaries", () => {
	test("retains explicit observed timing and rejects daily follow-up fields", () => {
		const parsed = customerMailReplyTaskRuleSaveInput.parse(input);
		expect(parsed.deadline).toEqual({ hours: 12, minutes: 0 });
		expect(parsed.reminderMinutes).toBe(30);
		expect(parsed.effectiveTime.timeZone).toBe("Asia/Shanghai");
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({ ...input, days: 30 })
				.success,
		).toBe(false);
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				taskType: "FOLLOW_CUSTOMER",
			}).success,
		).toBe(false);
	});
	test("rejects ambiguous or invalid execution schedules", () => {
		for (const change of [
			{ timeZone: "invalid-zone" },
			{ weekdays: [1, 1] },
			{ weekdays: [] },
			{ weekdays: [0] },
			{ start: "24:00" },
			{ end: "23:60" },
		])
			expect(
				customerMailReplyTaskRuleSaveInput.safeParse({
					...input,
					effectiveTime: { ...input.effectiveTime, ...change },
				}).success,
			).toBe(false);
		for (const deadline of [
			{ hours: 0, minutes: 0 },
			{ hours: 1, minutes: 60 },
			{ hours: -1, minutes: 0 },
			{ hours: 35791394, minutes: 8 },
		])
			expect(
				customerMailReplyTaskRuleSaveInput.safeParse({ ...input, deadline })
					.success,
			).toBe(false);
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				deadline: { hours: 0, minutes: 1 },
			}).success,
		).toBe(true);
	});
	test("reuses actor and customer criteria validation without accepting forged fields", () => {
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				executors: { mode: "MEMBER", memberIds: ["one", "one"] },
			}).success,
		).toBe(false);
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				executors: { mode: "ROLE", roleIds: [] },
			}).success,
		).toBe(false);
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				configuredById: "other",
			}).success,
		).toBe(false);
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				target: {
					mode: "CUSTOM",
					conditions: input.target.conditions,
					expression: "1 OR 2",
				},
			}).success,
		).toBe(false);
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				mode: "update",
				id: "owned-rule",
			}).success,
		).toBe(false);
		expect(
			customerMailReplyTaskRuleSaveInput.safeParse({
				...input,
				mode: "update",
				id: "owned-rule",
				version: 1,
			}).success,
		).toBe(true);
	});
});
