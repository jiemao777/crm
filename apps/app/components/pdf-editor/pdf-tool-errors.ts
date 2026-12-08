import type { PdfToolErrorCode } from "@crm/db/pdf-tools-contracts";
import { translate, type Language } from "@/lib/i18n-core";

export function sharedRedactionPages(error: unknown): number[] {
	if (
		!(error instanceof Error) ||
		error.message !== "REDACTION_SHARED_CONTENT" ||
		!("data" in error) ||
		!error.data ||
		typeof error.data !== "object" ||
		!("relatedPages" in error.data) ||
		!Array.isArray(error.data.relatedPages)
	)
		return [];
	return error.data.relatedPages.filter(
		(page): page is number => Number.isSafeInteger(page) && page > 0,
	);
}

export function pdfToolErrorMessage(
	code: PdfToolErrorCode,
	language: Language = "zh",
): string {
	return translate(language, `pdfEditor.${code}`);
}
