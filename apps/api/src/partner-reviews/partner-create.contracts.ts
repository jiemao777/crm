import { z } from "zod";

export const initialPartnerFields = {
	requestId: z
		.string()
		.regex(/^[a-f0-9]{32}$/)
		.optional(),
	number: z.string().max(200).optional(),
	bankName: z.string().trim().max(300).optional(),
	swiftCode: z
		.string()
		.regex(/^[A-Z0-9]{0,11}$/, "SWIFT 须为 1 至 11 位大写字母或数字")
		.optional(),
	bankNotes: z.string().trim().max(3000).optional(),
	attachmentId: z.uuid().optional(),
};

export type InitialPartnerFields = Partial<
	Record<keyof typeof initialPartnerFields, string>
>;
export function validateInitialFields(
	input: InitialPartnerFields & { id?: string },
	ctx: z.RefinementCtx,
) {
	if (
		input.id &&
		Object.keys(initialPartnerFields).some(
			(key) => input[key as keyof InitialPartnerFields] !== undefined,
		)
	)
		ctx.addIssue({
			code: "custom",
			path: ["id"],
			message: "随附资料仅可用于新建档案",
		});
	if (input.number || input.bankName || input.swiftCode || input.bankNotes) {
		if (!input.number?.trim())
			ctx.addIssue({
				code: "custom",
				path: ["number"],
				message: "请填写收款账号",
			});
		if (!input.bankName)
			ctx.addIssue({
				code: "custom",
				path: ["bankName"],
				message: "请填写银行全名",
			});
	}
}
