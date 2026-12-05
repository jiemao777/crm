import { z } from "zod";
import { mailReturnPath } from "../mail/mail-header-flags";

type IncomingMail = {
	direction: string;
	autoResponse: boolean;
	returnPath: string | null;
	recipients: unknown;
	deletedAt: Date | null;
};

const address = z.email();

export function autoReplyRecipient(
	message: IncomingMail,
	mailboxEmail: string,
	verifiedAliases: readonly string[] = [],
): string | null {
	if (
		message.direction !== "INBOUND" ||
		message.autoResponse ||
		message.deletedAt
	)
		return null;
	const reversePath = mailReturnPath(message.returnPath);
	if (!reversePath || reversePath === "<>") return null;
	const match = /^<([^<>]+)>$/.exec(reversePath);
	const recipient = match?.[1];
	if (!recipient || !address.safeParse(recipient).success) return null;
	const owned = new Set(
		[mailboxEmail, ...verifiedAliases].map((email) =>
			email.trim().toLowerCase(),
		),
	);
	if (owned.has(recipient.toLowerCase())) return null;
	if (!Array.isArray(message.recipients)) return null;
	const explicitlyAddressed = message.recipients.some((entry) => {
		if (!entry || typeof entry !== "object") return false;
		const fields = entry as Record<string, unknown>;
		return (
			(fields.kind === "to" || fields.kind === "cc") &&
			typeof fields.email === "string" &&
			owned.has(fields.email.trim().toLowerCase())
		);
	});
	return explicitlyAddressed ? recipient : null;
}
