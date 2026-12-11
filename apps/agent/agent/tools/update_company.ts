import { defineTool } from "eve/tools";
import { z } from "zod";
import { isAutomated, sharedRecordWrite } from "../lib/approval";
import {
	COMPANY_PROFILE_FIELDS,
	type CompanyProfileField,
	companyProfilePrompt,
	updateCompanyProfile,
} from "../lib/company-profile";

export default defineTool({
	approval: {
		request: async (request) =>
			isAutomated(request.session)
				? {
						type: "denied" as const,
						reason: "Company details are only updated while a rep is present.",
					}
				: sharedRecordWrite(request),
		prompt: ({ input }) => companyProfilePrompt(input),
	},
	description:
		"Fill in or correct a company's street address, city, state and phone. Use it when a rep asks to save one of these and you have read the value in our own correspondence or they told you it. The rep sees every value and approves before anything is written. An empty field needs only the value. To replace something already on the record, pass exactly what is there now as currentValue — read_company_history returns it under profile. When two sources disagree, ask the rep which is right instead of choosing.",
	inputSchema: z.object({
		companyId: z.string(),
		changes: z
			.array(
				z.object({
					field: z.enum(
						COMPANY_PROFILE_FIELDS as [
							CompanyProfileField,
							...CompanyProfileField[],
						],
					),
					value: z
						.string()
						.trim()
						.min(1)
						.max(500)
						.describe("The value exactly as the source states it."),
					currentValue: z
						.string()
						.max(2_000)
						.optional()
						.describe("What the field holds now. Omit when it is empty."),
				}),
			)
			.min(1)
			.max(COMPANY_PROFILE_FIELDS.length),
		evidence: z
			.array(z.string().trim().min(1).max(500))
			.min(1)
			.max(5)
			.describe(
				"Where each value came from, in the rep's language: who wrote it, when, and the words they used.",
			),
	}),
	async execute(input, ctx) {
		return updateCompanyProfile(ctx.session, input);
	},
});
