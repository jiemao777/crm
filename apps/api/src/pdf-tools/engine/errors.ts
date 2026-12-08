import type { PdfToolErrorCode } from "@crm/db/pdf-tools-contracts";

export class PdfToolError extends Error {
	constructor(
		readonly code: PdfToolErrorCode,
		message = String(code),
	) {
		super(message);
		this.name = "PdfToolError";
	}
}
