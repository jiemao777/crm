import { z } from "zod";

const id = z.string().trim().min(1).max(120);
const amount = z
	.string()
	.trim()
	.regex(
		/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/,
		"费用金额须为非负数，最多两位小数",
	);

export const orderFeeItemListInput = z.object({
	page: z.number().int().min(1).max(100_000).default(1),
});

export const orderFeeItemSaveInput = z
	.object({
		id: id.optional(),
		version: z.number().int().nonnegative(),
		name: z.string().trim().min(1).max(100),
		description: z.string().trim().max(2000),
		active: z.boolean(),
	})
	.refine(({ id, version }) => (id ? version > 0 : version === 0), {
		message: "费用项目版本无效",
	});

const newOrderFee = z.strictObject({
	feeItemId: id,
	expectedFeeItemVersion: z.number().int().positive(),
	amount,
});

const existingOrderFee = z.strictObject({
	id,
	amount: amount.optional(),
});

export const orderFeeCreateRows = z.array(newOrderFee).max(1000);
export const orderFeeUpdateInput = z.object({
	version: z.number().int().nonnegative(),
	currency: z.string().trim(),
	rows: z.array(z.union([newOrderFee, existingOrderFee])).max(1000),
});

export type OrderFeeInput = z.infer<typeof orderFeeUpdateInput>["rows"][number];
