import { z } from "zod";
import { ORDER_STATUSES, orderStatusOptionIdInput } from "./deals.contracts";

export const saveOrderStatusInput = z
	.object({
		id: orderStatusOptionIdInput.optional(),
		version: z.number().int().nonnegative(),
		name: z.string().trim().min(1).max(100),
		phase: z.enum(ORDER_STATUSES),
		sortOrder: z.number().int().nonnegative().max(2147483647),
	})
	.refine(({ id, version }) => (id ? version > 0 : version === 0), {
		message: "订单状态版本无效",
		path: ["version"],
	});

export const deleteOrderStatusInput = z.object({
	id: orderStatusOptionIdInput,
	version: z.number().int().positive(),
});

export const setOrderTransitionInput = z
	.object({
		fromId: orderStatusOptionIdInput,
		toId: orderStatusOptionIdInput,
		allowed: z.boolean(),
		expectedAllowed: z.boolean(),
	})
	.refine(({ fromId, toId }) => fromId !== toId, {
		message: "相同状态无需设置流转规则",
		path: ["toId"],
	});
