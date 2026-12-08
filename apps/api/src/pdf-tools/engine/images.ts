import {
	PDF_EDIT_MAX_IMAGE_BYTES,
	PDF_EDIT_MAX_TOTAL_IMAGE_BYTES,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { decode } from "jpeg-js";
import type { PDFDocument } from "pdf-lib";
import { PNG } from "pngjs";
import { PdfToolError } from "./errors";

type ImageElement = Extract<PdfEditElement, { kind: "image" }>;

export async function embedImage(
	doc: PDFDocument,
	element: ImageElement,
	previousBytes: number,
) {
	const encoded = element.dataUrl.slice(element.dataUrl.indexOf(",") + 1);
	const bytes = Buffer.from(encoded, "base64");
	const totalBytes = previousBytes + bytes.length;
	if (
		!bytes.length ||
		bytes.length > PDF_EDIT_MAX_IMAGE_BYTES ||
		totalBytes > PDF_EDIT_MAX_TOTAL_IMAGE_BYTES
	)
		throw new PdfToolError("IMAGE_INVALID");
	const canonical = bytes.toString("base64");
	if (encoded !== canonical && encoded !== canonical.replace(/=+$/, ""))
		throw new PdfToolError("IMAGE_INVALID");
	try {
		if (element.dataUrl.startsWith("data:image/png;")) {
			PNG.sync.read(bytes);
			return { image: await doc.embedPng(bytes), totalBytes };
		}
		decode(bytes, { useTArray: true, tolerantDecoding: false });
		return { image: await doc.embedJpg(Uint8Array.from(bytes)), totalBytes };
	} catch {
		throw new PdfToolError("IMAGE_INVALID");
	}
}
