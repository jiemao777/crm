import { BadGatewayException } from "@nestjs/common";

export type SubmissionOutcome = "rejected" | "partial" | "uncertain";

const messages: Record<SubmissionOutcome, string> = {
	rejected:
		"The mail server did not accept this submission. Check the mailbox and recipients before retrying.",
	partial:
		"The mail server accepted only some recipients. Sending is locked to avoid duplicate delivery. Check the Sent folder and recipient results before any manual resend.",
	uncertain:
		"The mail submission result is unknown. Sending is locked to avoid duplicate delivery. Check the Sent folder and contact your administrator; absence from Sent does not prove it was not sent.",
};

export class MailSubmissionError extends BadGatewayException {
	readonly accepted: string[];
	readonly rejected: string[];
	constructor(
		readonly outcome: SubmissionOutcome,
		details: {
			accepted?: string[];
			rejected?: string[];
			reason?:
				| "MIME_TOO_LARGE"
				| "ACCOUNT_CHANGED"
				| "ATTACHMENT_INCOMPLETE"
				| "SENDING_DISABLED";
		} = {},
	) {
		const preparation = {
			SENDING_DISABLED:
				"Real mail sending is disabled in this environment. Your draft can still be saved.",
			MIME_TOO_LARGE:
				"The encoded message exceeds the 30 MiB transport limit. Reduce the body or attachments before retrying.",
			ACCOUNT_CHANGED:
				"The sending mailbox changed after this submission was prepared. Review the sender before retrying.",
			ATTACHMENT_INCOMPLETE:
				"An attachment is incomplete. Replace it before sending.",
		};
		super(details.reason ? preparation[details.reason] : messages[outcome]);
		this.accepted = details.accepted ?? [];
		this.rejected = details.rejected ?? [];
	}
}

export function classifySubmissionError(error: unknown): SubmissionOutcome {
	if (error instanceof MailSubmissionError) return error.outcome;
	if (!error || typeof error !== "object") return "uncertain";
	const value = error as {
		command?: unknown;
		code?: unknown;
		responseCode?: unknown;
	};
	const command =
		typeof value.command === "string" ? value.command.toUpperCase() : "";
	const beforeData =
		["EHLO", "HELO", "STARTTLS", "MAIL FROM", "RCPT TO"].includes(command) ||
		command.startsWith("AUTH ");
	if (beforeData) return "rejected";
	if (
		command === "API" &&
		(value.code === "EAUTH" || value.code === "EENVELOPE")
	)
		return "rejected";
	if (
		command === "DATA" &&
		typeof value.responseCode === "number" &&
		value.responseCode >= 400 &&
		value.responseCode <= 599
	)
		return "rejected";
	return "uncertain";
}

export function assertSubmissionAccepted(info: unknown) {
	if (!info || typeof info !== "object")
		throw new MailSubmissionError("uncertain");
	const value = info as { accepted?: unknown; rejected?: unknown };
	if (!Array.isArray(value.accepted) || !Array.isArray(value.rejected))
		throw new MailSubmissionError("uncertain");
	if (
		[...value.accepted, ...value.rejected].some(
			(address) => typeof address !== "string" || !address.trim(),
		)
	)
		throw new MailSubmissionError("uncertain");
	if (!value.accepted.length)
		throw new MailSubmissionError(
			value.rejected.length ? "rejected" : "uncertain",
		);
	if (value.rejected.length)
		throw new MailSubmissionError("partial", {
			accepted: value.accepted,
			rejected: value.rejected,
		});
}
