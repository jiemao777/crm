import type { PdfToolErrorCode } from "@crm/db/pdf-tools-contracts";
import { translate, type Language } from "@/lib/i18n-core";

export function pdfToolErrorMessage(
	code: PdfToolErrorCode,
	language: Language = "zh",
): string {
	return translate(language, `pdfEditor.${code}`);
}
