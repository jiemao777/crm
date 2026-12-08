import {
	EncryptedPDFError,
	PDFAcroSignature,
	PDFDict,
	PDFDocument,
} from "pdf-lib";
import { PdfToolError } from "./errors";

export type PdfInspection = {
	pageCount: number;
	encrypted: boolean;
	signed: boolean;
};

export async function openPdf(bytes: Uint8Array) {
	if (!Buffer.from(bytes.subarray(0, 5)).equals(Buffer.from("%PDF-")))
		throw new PdfToolError("NOT_A_PDF");
	try {
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		const pageCount = doc.getPageCount();
		const fields = doc.catalog.getAcroForm()?.getAllFields() ?? [];
		const signed = fields.some(
			([field]) =>
				field instanceof PDFAcroSignature && field.V() instanceof PDFDict,
		);
		return {
			doc,
			inspection: { pageCount, encrypted: doc.isEncrypted, signed },
		};
	} catch (error) {
		if (
			error instanceof EncryptedPDFError ||
			(error instanceof Error &&
				error.message === new EncryptedPDFError().message)
		)
			throw new PdfToolError("PDF_ENCRYPTED");
		throw new PdfToolError("PDF_DAMAGED");
	}
}

export async function inspectPdf(bytes: Uint8Array): Promise<PdfInspection> {
	return (await openPdf(bytes)).inspection;
}
