import type { PdfEditDocument } from "@crm/db/pdf-tools-contracts";
import type {
	organizePdf,
	redactionAvailable,
	splitPdf,
	pageImages,
	pageObjects,
	formFields,
} from "./engine";
export type PdfInspection = {
	pageCount: number;
	encrypted: boolean;
	signed: boolean;
};
export interface PdfEngine {
	pageObjects: typeof pageObjects;
	pageImages: typeof pageImages;
	formFields: typeof formFields;
	organizePdf: typeof organizePdf;
	splitPdf: typeof splitPdf;
	redactionAvailable: typeof redactionAvailable;
	inspectPdf(bytes: Uint8Array): Promise<PdfInspection>;
	applyPdfEdits(
		bytes: Uint8Array,
		edits: PdfEditDocument,
		options: {
			fontBytes: Uint8Array | null;
			acknowledgeSignatureLoss: boolean;
			maxPages: number;
			redactDpi?: number;
			sealImages?: ReadonlyMap<string, Uint8Array>;
		},
	): Promise<Uint8Array>;
	loadCjkFont(): Promise<Uint8Array | null>;
}
export const PDF_ENGINE = Symbol("PDF_ENGINE");
