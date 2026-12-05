import { readReceiptRequestHeaders } from "./mail-read-receipt";

export function mailSubmissionHeaders(
	fromEmail: string,
	readReceiptRequested: boolean,
	automaticReply: boolean,
) {
	return automaticReply
		? { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" }
		: readReceiptRequestHeaders(readReceiptRequested, fromEmail);
}

export function mailEnvelopeSender(fromEmail: string, automaticReply: boolean) {
	return automaticReply ? "" : fromEmail;
}
