type Message = {
	direction: "INBOUND" | "OUTBOUND";
	fromEmail: string;
	fromName?: string | null;
	fromImageUrl?: string | null;
	recipients: { email: string; name?: string | null; kind: string }[];
};

export function mailCorrespondent(messages: Message[]) {
	const inbound = messages.find((message) => message.direction === "INBOUND");
	if (inbound)
		return {
			email: inbound.fromEmail,
			name: inbound.fromName || inbound.fromEmail,
			image: inbound.fromImageUrl,
		};
	const recipient = messages[0]?.recipients.find(
		(person) => person.kind === "to",
	);
	return recipient
		? {
				email: recipient.email,
				name: recipient.name || recipient.email,
				image: null,
			}
		: null;
}
