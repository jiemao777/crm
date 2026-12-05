import { z } from "zod";

const id = z.string().trim().min(1).max(100);
const version = z.number().int().positive().max(2147483647);

export const customerPoolRuleTarget = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("GROUP"), groupId: id.nullable() }).strict(),
	z.object({ kind: z.literal("STAGE"), stageId: id.nullable() }).strict(),
	z.object({ kind: z.literal("SEGMENT"), segmentId: id }).strict(),
]);

const rule = {
	name: z.string().trim().min(1).max(500),
	enabled: z.boolean(),
	target: customerPoolRuleTarget,
	condition: z
		.object({
			kind: z.literal("NO_CONTACT"),
			days: z.number().int().positive().max(2147483647),
		})
		.strict(),
	startsAt: z.iso
		.datetime({ offset: true })
		.refine((value) => Number.isFinite(Date.parse(value))),
};

export const customerPoolRuleSaveInput = z.discriminatedUnion("mode", [
	z.object({ mode: z.literal("create"), ...rule }).strict(),
	z.object({ mode: z.literal("update"), id, version, ...rule }).strict(),
]);

export const customerPoolRuleToggleInput = z
	.object({ id, version, enabled: z.boolean() })
	.strict();
export const customerPoolRuleDeleteInput = z.object({ id, version }).strict();
