"use client";

import { PDF_TOOL_ERROR_CODES } from "@crm/db/pdf-tools-contracts";
import { useQuery } from "@tanstack/react-query";
import { pdfPreviewBytes } from "@/lib/load-pdf-preview";
import { useTRPC } from "@/lib/trpc/client";
import { translate, type Language } from "@/lib/i18n-core";
import { pdfToolErrorMessage } from "./pdf-tool-errors";

export function usePdfCapabilities() {
	const api = useTRPC();
	return useQuery(
		api.pdfTools.capabilities.queryOptions(undefined, { staleTime: 60000 }),
	);
}

export function failureMessage(error: unknown, language: Language) {
	const code = PDF_TOOL_ERROR_CODES.find(
		(value) => error instanceof Error && error.message === value,
	);
	return code
		? pdfToolErrorMessage(code, language)
		: translate(language, "pdfTools.failed");
}

export function fileUrl(id: string) {
	return "/api/pdf-tools/files/" + encodeURIComponent(id);
}

export async function downloadPdf(id: string, name: string) {
	const bytes = await pdfPreviewBytes(fileUrl(id));
	const url = URL.createObjectURL(
		new Blob([bytes], { type: "application/pdf" }),
	);
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.hidden = true;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60000);
}
