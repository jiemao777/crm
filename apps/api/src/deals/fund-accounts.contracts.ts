import { z } from "zod";

const identifier = z.string().trim().min(1).max(100);
const version = z.number().int().positive();

export const fundAccountListInput = z.object({
	page: z.number().int().min(1).max(100000).default(1),
});

export const fundAccountSaveInput = z
	.object({
		id: identifier.optional(),
		version: z.number().int().nonnegative(),
		name: z.string().trim().min(1).max(100),
		holder: z.string().trim().min(1).max(300),
		bank: z.string().trim().min(1).max(300),
		number: z.string().trim().min(1).max(200).optional(),
		address: z.string().trim().max(2000),
		moreInformation: z.string().trim().max(10000),
		active: z.boolean(),
	})
	.refine(
		(input) =>
			input.id ? input.version > 0 : input.version === 0 && !!input.number,
		{
			message: "新增账户必须填写完整银行账号，更新时需要账户版本",
		},
	);

export const orderFundAccountInput = z.object({
	fundAccountId: identifier.nullable().optional(),
	expectedFundAccountVersion: version.optional(),
});
