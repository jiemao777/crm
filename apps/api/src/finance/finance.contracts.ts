import { z } from "zod";
import { listInput } from "../trpc/list-input";

const range = z.object({
	from: z.iso.date().optional(),
	to: z.iso.date().optional(),
});
export const receivablesInput = listInput.extend({
	companyId: z.string().trim().min(1).max(200).optional(),
	overdue: z.boolean().default(false),
});
export const payablesInput = listInput.extend({
	supplierId: z.string().trim().min(1).max(200).optional(),
});
export const profitInput = listInput.merge(range);
