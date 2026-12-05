import { z } from "zod";

export type FormRules = {
	mailbox: string;
	contactSender: string;
	contactPrefix: string;
	inquirySender: string;
	inquiryPrefix: string;
};

type Notification = {
	from: { email: string };
	subject: string | null;
	body: string;
	replyTo?: { email: string }[];
};

function headerFields(text: string) {
	const fields = new Map<string, string | null>();
	for (const line of text.split("\n")) {
		const colon = line.indexOf(":");
		if (colon < 1) continue;
		const label = line.slice(0, colon).trim().toLowerCase();
		const value = line.slice(colon + 1).trim();
		fields.set(label, fields.has(label) ? null : value || null);
	}
	return fields;
}

export function websiteForm(rules: FormRules, mail: Notification) {
	const sender = mail.from.email.trim().toLowerCase();
	const subject = mail.subject ?? "";
	const contact =
		sender === rules.contactSender.toLowerCase() &&
		subject.startsWith(rules.contactPrefix);
	const inquiry =
		sender === rules.inquirySender.toLowerCase() &&
		subject.startsWith(rules.inquiryPrefix);
	if (!contact && !inquiry) return null;

	const body = mail.body.replace(/\r\n?/g, "\n").trim();
	const marker = (
		contact ? /^Message Body:[ \t]*/im : /^Message:[ \t]*/im
	).exec(body);
	const fields = headerFields(marker ? body.slice(0, marker.index) : "");
	const from = fields.get("from")?.match(/^([^<>]*)<([^<>]+)>$/);
	const candidate = (contact ? from?.[2] : fields.get("email"))
		?.trim()
		.toLowerCase();
	const customerEmail =
		candidate &&
		z.email().safeParse(candidate).success &&
		candidate !== sender &&
		candidate !== rules.mailbox.toLowerCase() &&
		(mail.replyTo ?? []).every(
			(address) => address.email.trim().toLowerCase() === candidate,
		)
			? candidate
			: null;
	const message = marker
		? body
				.slice(marker.index + marker[0].length)
				.split(
					/\n(?:--[ \t]*\n)?(?:This e-mail was sent from a contact form|Sent (?:via|from) [^\n]*inquiry form)/i,
				)[0]
				?.trim()
		: null;
	return {
		template: contact ? "CONTACT" : "INQUIRY",
		customerEmail,
		customerName: (contact ? from?.[1]?.trim() : fields.get("name")) || null,
		companyName: fields.get("company") ?? null,
		country: fields.get("country") ?? null,
		phone: fields.get("phone") ?? fields.get("whatsapp") ?? null,
		request: [fields.get("product of interest"), message]
			.filter(Boolean)
			.join("\n"),
	};
}
