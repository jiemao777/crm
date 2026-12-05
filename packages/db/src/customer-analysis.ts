import { z } from "zod";

export const customerAnalysisInput = z.object({
	id: z.string().min(1).max(160),
	language: z.enum(["zh", "zh-Hant", "en"]),
});

export const analysisEvidence = z.object({
	kind: z.enum(["mail", "followup", "deal", "quote", "order", "payment"]),
	id: z.string().min(1),
	threadId: z.string().optional(),
	label: z.string().max(300),
	date: z.string(),
	detail: z.string().max(1800),
});

export const analysisMaterial = z.object({
	language: customerAnalysisInput.shape.language,
	from: z.string(),
	until: z.string(),
	mailCount: z.number().int().nonnegative(),
	activeDays: z.number().int().nonnegative(),
	evidence: z.array(analysisEvidence).min(1).max(160),
});

const finding = z.object({
	text: z.string().min(1).max(700),
	sources: z.array(z.number().int().min(1)).min(1).max(5),
});

export const analysisReport = z.object({
	summary: z.array(finding).min(1).max(4),
	interactions: z.array(finding).max(6),
	value: z.array(finding).max(6),
	nextSteps: z.array(finding).max(6),
});

export type AnalysisEvidence = z.infer<typeof analysisEvidence>;
export type AnalysisReport = z.infer<typeof analysisReport>;

export function parseAnalysisReport(raw: unknown, sourceCount: number) {
	const report = analysisReport.parse(raw);
	for (const findings of Object.values(report)) {
		for (const finding of findings) {
			if (finding.sources.some((index) => index > sourceCount))
				throw new Error("Unknown customer analysis source");
		}
	}
	return report;
}
