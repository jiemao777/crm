import type { PdfEditDocument } from "@crm/db/pdf-tools-contracts";
export type PdfInspection = {
	pageCount: number;
	encrypted: boolean;
	signed: boolean;
};
export interface PdfEngine {
	inspectPdf(bytes: Uint8Array): Promise<PdfInspection>;
	applyPdfEdits(
		bytes: Uint8Array,
		edits: PdfEditDocument,
		options: {
			fontBytes: Uint8Array;
			acknowledgeSignatureLoss: boolean;
			maxPages: number;
		},
	): Promise<Uint8Array>;
	loadCjkFont(): Promise<Uint8Array | null>;
}
export const PDF_ENGINE = Symbol("PDF_ENGINE");
