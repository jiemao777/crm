import { describe, expect, test } from "bun:test";
import { customerFollowTaskRuleSaveInput } from "@crm/db/customer-follow-task-contracts";
import { customerMailReplyTaskRuleSaveInput } from "@crm/db/customer-mail-reply-task-contracts";
import { taskRuleStatusUpdate } from "@/lib/customer-task-rule-status";

const common = {
	id: "rule-1",
	name: "联系买家",
	description: "询盘跟进",
	enabled: false,
	version: 14,
	executorMode: "ROLE" as const,
	roleIds: ["sales"],
	memberIds: [],
	target: { mode: "ALL" as const },
	targetInvalid: false,
	createdById: "author",
	configuredById: "editor",
	creator: { id: "author", name: "创建人" },
	deletedAt: null,
	createdAt: "2026-11-01T00:00:00Z",
	updatedAt: "2026-11-15T00:00:00Z",
};
const follow = {
	taskType: "FOLLOW_CUSTOMER" as const,
	rule: { ...common, days: 7, reminderDays: 2 },
};
const mail = {
	taskType: "REPLY_EMAIL" as const,
	rule: {
		...common,
		executorMode: "MEMBER" as const,
		roleIds: [],
		memberIds: ["seller"],
		effectiveTime: {
			timeZone: "Asia/Shanghai",
			weekdays: [2, 5],
			start: "09:30",
			end: "17:00",
		},
		deadlineMinutes: 145,
		reminderMinutes: 20,
		filterAutoReplies: true,
	},
};

describe("task rule status switches", () => {
	test("sends the displayed version and preserves follow-up timing and executors", () => {
		const change = customerFollowTaskRuleSaveInput.parse(
			taskRuleStatusUpdate(follow, true),
		);
		expect(change).toEqual({
			mode: "update",
			id: common.id,
			version: common.version,
			taskType: follow.taskType,
			name: common.name,
			description: common.description,
			enabled: true,
			target: common.target,
			executors: { mode: "ROLE", roleIds: ["sales"] },
			days: 7,
			reminderDays: 2,
		});
	});
	test("retains mail deadlines, reminders, filtering, schedule and member scope", () => {
		const change = customerMailReplyTaskRuleSaveInput.parse(
			taskRuleStatusUpdate(mail, false),
		);
		expect(change).toEqual({
			mode: "update",
			id: common.id,
			version: common.version,
			taskType: mail.taskType,
			name: common.name,
			description: common.description,
			enabled: false,
			target: common.target,
			executors: { mode: "MEMBER", memberIds: ["seller"] },
			deadline: { hours: 2, minutes: 25 },
			reminderMinutes: 20,
			filterAutoReplies: true,
			effectiveTime: mail.rule.effectiveTime,
		});
	});
	test("requires repair when a stored customer target or mail schedule cannot be represented", () => {
		expect(() =>
			taskRuleStatusUpdate(
				{
					...follow,
					rule: { ...follow.rule, target: null, targetInvalid: true },
				},
				true,
			),
		).toThrow("客户条件");
		expect(() =>
			taskRuleStatusUpdate(
				{ ...mail, rule: { ...mail.rule, effectiveTime: {} } },
				true,
			),
		).toThrow("生效时段");
	});
});
