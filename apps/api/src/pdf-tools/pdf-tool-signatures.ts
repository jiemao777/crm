import { join } from "node:path";
import type { Prisma } from "@crm/db";
import {
	PDF_TOOL_MAX_SIGNATURE_BYTES,
	pdfToolSignatureCreateInput,
} from "@crm/db/pdf-tools-contracts";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { PNG } from "pngjs";
import { PdfToolFailure, requirePdfStorage } from "./pdf-tool-storage";

export const signatureMetadata = {
	id: true,
	name: true,
	width: true,
	height: true,
	createdAt: true,
} satisfies Prisma.PdfToolSignatureSelect;

export function signatureRoot() {
	return join(requirePdfStorage(), "signatures");
}
export function signatureOwner(ownerId: string) {
	return { organizationId: WORKSPACE_ID, ownerId };
}

export function signatureImage(input: { name: string; dataUrl: string }) {
	const parsed = pdfToolSignatureCreateInput.safeParse(input);
	if (!parsed.success) throw new PdfToolFailure("IMAGE_INVALID");
	return validatedPng(parsed.data, PDF_TOOL_MAX_SIGNATURE_BYTES, 2000);
}

export function validatedPng(
	input: { name: string; dataUrl: string },
	maxBytes: number,
	maxDimension: number,
) {
	const encoded = input.dataUrl.slice("data:image/png;base64,".length);
	const bytes = Buffer.from(encoded, "base64");
	try {
		if (
			bytes.length > maxBytes ||
			bytes.toString("base64").replace(/=+$/, "") !==
				encoded.replace(/=+$/, "") ||
			!bytes
				.subarray(0, 8)
				.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
			bytes.toString("ascii", 12, 16) !== "IHDR"
		)
			throw new Error();
		const width = bytes.readUInt32BE(16),
			height = bytes.readUInt32BE(20);
		if (!width || !height || Math.max(width, height) > maxDimension)
			throw new Error();
		const decoded = PNG.sync.read(bytes);
		if (decoded.width !== width || decoded.height !== height) throw new Error();
		return { bytes, width, height, name: input.name };
	} catch {
		throw new PdfToolFailure("IMAGE_INVALID");
	}
}
