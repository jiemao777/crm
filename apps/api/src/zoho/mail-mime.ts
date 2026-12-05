import type { SendMailOptions } from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { MailSubmissionError } from "./mail-submission";

export const MAX_ENCODED_MESSAGE_BYTES = 30 * 1024 * 1024;

const urgentHeaders = {
	"X-Priority": "1 (Highest)",
	Importance: "High",
	"X-MSMail-Priority": "High",
};

export async function compileMail(
	message: SendMailOptions,
	options?: { keepBcc?: boolean },
) {
	const compiled = new MailComposer({
		...message,
		...(message.priority === "high"
			? {
					headers: Array.isArray(message.headers)
						? [
								...message.headers,
								...Object.entries(urgentHeaders).map(([key, value]) => ({
									key,
									value,
								})),
							]
						: { ...message.headers, ...urgentHeaders },
				}
			: {}),
		disableFileAccess: true,
		disableUrlAccess: true,
	}).compile();
	if (options?.keepBcc) compiled.keepBcc = true;
	const messageId = compiled.messageId();
	const raw = await compiled.build();
	if (raw.byteLength > MAX_ENCODED_MESSAGE_BYTES)
		throw new MailSubmissionError("rejected", { reason: "MIME_TOO_LARGE" });
	return { raw, messageId };
}
