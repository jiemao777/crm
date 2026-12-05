import { z } from "zod";
import { workflowNumberKinds } from "./workflow-number";

export const workflowRulesSaveInput = z.object({
	version: z.number().int().min(1).max(2_147_483_646),
	purchaseApprovalThresholdCny: z
		.string()
		.trim()
		.regex(/^\d{1,16}(\.\d{1,2})?$/)
		.refine((value) => /[1-9]/.test(value), "审批门槛必须大于零")
		.nullable(),
	numberPrefixes: z.record(
		z.enum(workflowNumberKinds),
		z
			.string()
			.trim()
			.toUpperCase()
			.regex(
				/^[A-Z][A-Z0-9]{0,11}$/,
				"前缀须为 1–12 位大写字母或数字，并以字母开头",
			),
	),
});
