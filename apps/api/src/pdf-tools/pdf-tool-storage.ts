import { resolve } from "node:path";
import {
	PDF_TOOL_ERROR_CODES,
	type PdfToolErrorCode,
} from "@crm/db/pdf-tools-contracts";
import { HttpException } from "@nestjs/common";
import { SharedRedactionContentError } from "./engine/errors";
import {
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
	writeCustomerDocument,
} from "../companies/customer-document-storage";

export const PDF_TOOL_MAX_BYTES = 100 * 1024 * 1024;
export const PDF_TOOL_MAX_PAGES = 2000;
const status: Record<PdfToolErrorCode, number> = {
	OCR_UNAVAILABLE: 503,
	OCR_FAILED: 422,
	OCR_BUSY: 409,
	OCR_PAGE_LIMIT: 400,
	OCR_TIMEOUT: 504,
	OCR_INVALID_RESULT: 422,
	PDF_TOOL_DISABLED: 503,
	PAGE_PLAN_INVALID: 400,
	REDACTION_UNAVAILABLE: 503,
	REDACTION_SHARED_CONTENT: 409,
	PDF_EDITING_UNAVAILABLE: 503,
	FILE_NOT_FOUND: 404,
	FILE_CHANGED: 409,
	NOT_A_PDF: 400,
	PDF_ENCRYPTED: 400,
	PDF_DAMAGED: 400,
	PDF_SIGNED: 409,
	PDF_TOO_LARGE: 413,
	TOO_MANY_PAGES: 400,
	ELEMENT_OUT_OF_PAGE: 400,
	IMAGE_INVALID: 400,
	IMAGE_NOT_FOUND: 409,
	OBJECT_CHANGED: 409,
	OBJECT_LIMIT: 413,
	IMAGE_SHARED_CONTENT: 409,
	FORM_UNSUPPORTED: 400,
	FORM_VALUE_INVALID: 400,
	SIGNATURE_LIMIT: 409,
	SEAL_LIMIT: 409,
	SEAL_FORBIDDEN: 403,
	SEAL_NOT_FOUND: 404,
	SOURCE_FORBIDDEN: 403,
	SOURCE_GONE: 404,
};
export class PdfToolFailure extends HttpException {
	constructor(
		readonly code: PdfToolErrorCode,
		readonly relatedPages?: number[],
	) {
		super({ message: code, code, relatedPages }, status[code]);
	}
}
export function externalFailure(error: unknown, fallback: PdfToolErrorCode) {
	if (error instanceof PdfToolFailure) return error;
	if (error instanceof SharedRedactionContentError)
		return new PdfToolFailure(error.code, error.relatedPages);
	const code =
		error && typeof error === "object" && "code" in error
			? PDF_TOOL_ERROR_CODES.find((code) => code === error.code)
			: undefined;
	return new PdfToolFailure(code ?? fallback);
}
export function pdfStorageRoot() {
	const root = process.env.PDF_TOOL_STORAGE_DIR?.trim();
	return root ? resolve(root) : null;
}
export function requirePdfStorage() {
	const root = pdfStorageRoot();
	if (!root) throw new PdfToolFailure("PDF_TOOL_DISABLED");
	return root;
}
export type StoredPdf = Awaited<ReturnType<typeof writeCustomerDocument>>;
export async function readPdf(
	root: string,
	row: { storageKey: string; byteSize: bigint; sha256: string },
	missing: "FILE_NOT_FOUND" | "SOURCE_GONE" | "SEAL_NOT_FOUND",
) {
	if (row.byteSize > BigInt(PDF_TOOL_MAX_BYTES))
		throw new PdfToolFailure("PDF_TOO_LARGE");
	try {
		return await readVerifiedCustomerDocument(
			root,
			row.storageKey,
			row,
			PDF_TOOL_MAX_BYTES,
		);
	} catch (error) {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			error.code === "ENOENT"
		)
			throw new PdfToolFailure(missing);
		throw new PdfToolFailure("FILE_CHANGED");
	}
}
export async function storePdfParts<T>(
	root: string,
	parts: AsyncIterable<Uint8Array>,
	commit: (files: StoredPdf[]) => Promise<T>,
) {
	const files: StoredPdf[] = [];
	try {
		for await (const bytes of parts) {
			if (bytes.length > PDF_TOOL_MAX_BYTES)
				throw new PdfToolFailure("PDF_TOO_LARGE");
			files.push(await writeCustomerDocument(root, bytes, PDF_TOOL_MAX_BYTES));
		}
		return await commit(files);
	} catch (error) {
		await Promise.all(
			files.map((file) => deleteCustomerDocumentStorage(root, file.storageKey)),
		);
		throw error;
	}
}
export async function storePdf<T>(
	root: string,
	bytes: Uint8Array,
	commit: (file: StoredPdf) => Promise<T>,
) {
	if (bytes.length > PDF_TOOL_MAX_BYTES)
		throw new PdfToolFailure("PDF_TOO_LARGE");
	const file = await writeCustomerDocument(root, bytes, PDF_TOOL_MAX_BYTES);
	try {
		return await commit(file);
	} catch (error) {
		await deleteCustomerDocumentStorage(root, file.storageKey);
		throw error;
	}
}
