import { z } from "zod";

export const LEAD_EXTRACTION_TIMEOUT_MS = 90_000;
export const LEAD_EXTRACTION_BRIDGE_TIMEOUT_MS =
	LEAD_EXTRACTION_TIMEOUT_MS + 10_000;

export const CRM_AI_TASKS = [
	"advice",
	"reply",
	"followup",
	"polish",
	"mail",
	"settings",
	"customer",
	"chat",
] as const;
export type CrmAiTask = (typeof CRM_AI_TASKS)[number];

export const crmSetupValue = z.enum([
	"IGNORE",
	"WARN",
	"BLOCK",
	"FULL",
	"SUFFIX",
	"browser",
	"machine",
	"ai",
]);

export const crmSetupSchema = z.object({
	suggestions: z
		.array(
			z.object({
				key: z.string().min(1).max(64),
				value: crmSetupValue,
				reason: z.string().trim().min(1).max(450),
			}),
		)
		.max(5),
	toConfirm: z.array(z.string().trim().min(1).max(300)).max(4),
});

export const crmAdviceSchema = z.object({
	recommendations: z
		.array(
			z.object({
				suggestion: z.string().trim().min(1).max(500),
				evidence: z
					.array(
						z.object({
							sourceId: z.string().max(20),
							quote: z.string().trim().min(1).max(260),
						}),
					)
					.max(3),
			}),
		)
		.max(4),
	toConfirm: z.array(z.string().trim().min(1).max(350)).max(6),
});
