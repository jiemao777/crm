import { type MailRecipient, parseRecipientInput } from "./mail-recipients";

export function uniqueMailRecipients(entries: readonly MailRecipient[]) {
	const seen = new Set<string>();
	return entries.flatMap((entry) => {
		const parsed = parseRecipientInput(entry.email);
		const email = parsed.addresses[0]?.email;
		if (
			!email ||
			parsed.invalid.length ||
			parsed.addresses.length !== 1 ||
			seen.has(email)
		)
			return [];
		seen.add(email);
		return [{ email, name: entry.name }];
	});
}

export function applyContactSelection(
	selected: readonly MailRecipient[],
	pending: string,
) {
	const parsed = parseRecipientInput(pending);
	if (parsed.invalid.length)
		return { ok: false as const, reason: "invalid" as const };
	const recipients = uniqueMailRecipients([...selected, ...parsed.addresses]);
	if (recipients.length > 100)
		return { ok: false as const, reason: "limit" as const };
	return { ok: true as const, recipients };
}
