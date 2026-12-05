import { customerMailReplyTaskEffectiveTime } from "@crm/db/customer-mail-reply-task-contracts";
import type { RouterOutputs } from "@/lib/trpc/types";

type Entry = RouterOutputs["customerSettings"]["taskRules"]["rows"][number];

export function taskRuleStatusUpdate(entry: Entry, enabled: boolean) {
	const { rule } = entry;
	if (!rule.target || rule.targetInvalid)
		throw new Error("请先编辑并修复客户条件。");
	const common = {
		mode: "update" as const,
		id: rule.id,
		version: rule.version,
		name: rule.name,
		description: rule.description,
		enabled,
		executors:
			rule.executorMode === "ROLE"
				? { mode: "ROLE" as const, roleIds: rule.roleIds }
				: { mode: "MEMBER" as const, memberIds: rule.memberIds },
		target: rule.target,
	};
	if (entry.taskType === "FOLLOW_CUSTOMER")
		return {
			...common,
			taskType: entry.taskType,
			days: entry.rule.days,
			reminderDays: entry.rule.reminderDays,
		};
	const time = customerMailReplyTaskEffectiveTime.safeParse(
		entry.rule.effectiveTime,
	);
	if (!time.success) throw new Error("请先编辑并修复邮件规则的生效时段。");
	return {
		...common,
		taskType: entry.taskType,
		filterAutoReplies: entry.rule.filterAutoReplies,
		deadline: {
			hours: Math.floor(entry.rule.deadlineMinutes / 60),
			minutes: entry.rule.deadlineMinutes % 60,
		},
		reminderMinutes: entry.rule.reminderMinutes,
		effectiveTime: time.data,
	};
}
