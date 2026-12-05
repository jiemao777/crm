export type MailCustomerSourceMessage = {
	direction: "INBOUND" | "OUTBOUND";
	fromEmail: string;
	body?: string | null;
	bodyHtml?: string | null;
	snippet?: string | null;
};

const maxSourceLength = 10_000;
const quotedMessageSelector = "blockquote, .gmail_quote, .yahoo_quoted";
const emailPattern = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z0-9-]+/gi;

function quotedCustomerText(html: string, email: string): string | undefined {
	const template = document.createElement("template");
	template.innerHTML = html;
	const content = template.content;
	for (const element of content.querySelectorAll(
		"script, style, noscript, iframe, object, [hidden], [aria-hidden='true']",
	)) {
		element.remove();
	}
	for (const element of content.querySelectorAll("p, div, li, pre, tr")) {
		element.append("\n");
	}
	for (const element of content.querySelectorAll("td, th")) {
		element.append(" ");
	}
	for (const element of content.querySelectorAll("br, hr")) {
		element.replaceWith("\n");
	}
	return Array.from(content.querySelectorAll(quotedMessageSelector))
		.reverse()
		.map((quote) => (quote.textContent ?? "").trim())
		.find((text) => text.toLowerCase().match(emailPattern)?.includes(email));
}

export function mailCustomerSourceText(
	newestFirstMessages: readonly MailCustomerSourceMessage[],
	customerEmail: string,
	fallbackText = "",
): string {
	const email = customerEmail.trim().toLowerCase();
	const messages = [...newestFirstMessages].reverse();
	const customerText = messages
		.filter(
			(message) =>
				message.direction === "INBOUND" &&
				message.fromEmail.trim().toLowerCase() === email,
		)
		.map((message) => message.body?.trim() || message.snippet?.trim())
		.filter(Boolean)
		.join("\n\n");
	if (customerText) return customerText.slice(0, maxSourceLength);

	for (const { bodyHtml } of messages) {
		if (!bodyHtml) continue;
		const quotedText = quotedCustomerText(bodyHtml, email);
		if (quotedText) return quotedText.slice(0, maxSourceLength);
	}
	return fallbackText.slice(0, maxSourceLength);
}
