import { z } from "zod";

export const paymentPlanInstallments = z
	.array(
		z
			.object({
				name: z.string().trim().min(1).max(100),
				basisPoints: z.number().int().min(1).max(10000),
			})
			.strict(),
	)
	.min(1, "付款计划至少需要一期")
	.max(24, "付款计划最多 24 期")
	.refine(
		(rows) => rows.reduce((sum, row) => sum + row.basisPoints, 0) === 10000,
		"各期比例之和必须为 100%",
	);

export type PaymentPlanInstallments = z.infer<typeof paymentPlanInstallments>;

export function formatPaymentPlan(
	name: string,
	installments: PaymentPlanInstallments,
) {
	return `${name}：${installments
		.map((row) => `${row.name} ${row.basisPoints / 100}%`)
		.join("、")}`;
}
