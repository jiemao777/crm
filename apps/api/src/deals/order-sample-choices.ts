import type { Prisma } from "@crm/db";
import { z } from "zod";
import { replaceOrderSampleCreditRequests } from "../receipts/order-sample-credits";
import { replaceOrderSampleRevisions } from "../samples/order-sample-revisions";

const choiceId = z.string().trim().min(1).max(128);

export const orderSampleChoicesInput = z.object({
	sampleRevisionIds: z.array(choiceId).max(30).optional(),
	sampleCreditRequests: z
		.array(
			z.object({
				sampleId: choiceId,
				amount: z
					.string()
					.trim()
					.regex(/^\d{1,12}(?:\.\d{1,2})?$/),
			}),
		)
		.max(30)
		.optional(),
});

export const setOrderSampleChoicesInput = orderSampleChoicesInput.extend({
	id: choiceId,
	expectedUpdatedAt: z.iso.datetime(),
});
export type SetOrderSampleChoicesInput = z.infer<
	typeof setOrderSampleChoicesInput
>;

export async function applyOrderSampleChoices(
	tx: Prisma.TransactionClient,
	userId: string,
	input: z.infer<typeof orderSampleChoicesInput> & {
		orderId: string;
		companyId: string;
		currency: string;
	},
) {
	const {
		orderId,
		companyId,
		currency,
		sampleRevisionIds,
		sampleCreditRequests,
	} = input;
	if (sampleRevisionIds !== undefined)
		await replaceOrderSampleRevisions(tx, userId, {
			orderId,
			companyId,
			sampleRevisionIds,
		});
	if (sampleCreditRequests !== undefined)
		await replaceOrderSampleCreditRequests(tx, userId, {
			orderId,
			companyId,
			currency,
			sampleCreditRequests,
		});
}
