import { expect, test } from "bun:test";
import { customerFollowTaskRuleSaveInput } from "../src/companies/customer-follow-task.contracts";
import { customerFollowTaskTargetWhere } from "../src/companies/customer-follow-task-query";

test("follow task rules validate executor roles and compile scoped condition trees", () => {
	const rule = {
		mode: "create",
		name: "Follow customer",
		description: "",
		enabled: true,
		taskType: "FOLLOW_CUSTOMER",
		executors: { mode: "ROLE", roleIds: ["sales"] },
		target: { mode: "ALL" },
		days: 30,
		reminderDays: 3,
	};
	expect(customerFollowTaskRuleSaveInput.parse(rule).days).toBe(30);
	expect(
		customerFollowTaskRuleSaveInput.safeParse({
			...rule,
			executors: { mode: "ROLE", roleIds: ["sales", "sales"] },
		}).success,
	).toBe(false);
	expect(
		customerFollowTaskRuleSaveInput.safeParse({ ...rule, days: 0 }).success,
	).toBe(false);
	expect(
		customerFollowTaskRuleSaveInput.safeParse({
			...rule,
			mode: "update",
			id: "rule",
		}).success,
	).toBe(false);
	const conditions = [
		{ field: "customerStageId", operator: "eq", value: "stage" },
		{ field: "customerLevel", operator: "ne", value: "1" },
	];
	expect(
		customerFollowTaskTargetWhere({
			mode: "CUSTOM",
			conditions,
			expression: "1 OR 2",
		}),
	).toEqual({
		OR: [{ customerStageId: "stage" }, { NOT: { customerLevel: "1" } }],
	});
	expect(() =>
		customerFollowTaskTargetWhere({
			mode: "CUSTOM",
			conditions,
			expression: "3",
		}),
	).toThrow();
	expect(() =>
		customerFollowTaskTargetWhere({ mode: "ALL", conditions }),
	).toThrow();
});
