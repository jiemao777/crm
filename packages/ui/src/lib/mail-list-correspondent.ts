type Address = { name?: string | null; email: string };

export type MailListCorrespondentParts = {
	correspondent: string;
	address?: string;
};

function addressLabel(address: Address): string {
	const name = address.name?.trim();
	return name && name.toLowerCase() !== address.email.toLowerCase()
		? `${name} <${address.email}>`
		: address.email;
}

export function mailListCorrespondentParts(
	message:
		| {
				direction: "INBOUND" | "OUTBOUND";
				fromName?: string | null;
				fromEmail: string;
				recipients: Address[];
		  }
		| null
		| undefined,
	fallback: string,
	separator: string,
): MailListCorrespondentParts {
	if (!message) return { correspondent: fallback };
	if (message.direction === "OUTBOUND" && message.recipients.length)
		return {
			correspondent: message.recipients.map(addressLabel).join(separator),
		};
	const email = message.fromEmail?.trim();
	if (!email) return { correspondent: fallback };
	const name = message.fromName?.trim();
	if (!name || name.toLowerCase() === email.toLowerCase())
		return { correspondent: email };
	return { correspondent: name, address: email };
}

export function mailListCorrespondent(
	message:
		| {
				direction: "INBOUND" | "OUTBOUND";
				fromName?: string | null;
				fromEmail: string;
				recipients: Address[];
		  }
		| null
		| undefined,
	fallback: string,
	separator: string,
): string {
	const parts = mailListCorrespondentParts(message, fallback, separator);
	return parts.address
		? `${parts.correspondent} <${parts.address}>`
		: parts.correspondent;
}
