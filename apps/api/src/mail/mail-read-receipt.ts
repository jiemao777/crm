import { z } from "zod";

const email = z.string().trim().email().max(320);

export function readReceiptRequestHeaders(
	requested: boolean,
	actualFrom: string,
): Record<string, string> {
	if (!requested) return {};
	const parsed = email.safeParse(actualFrom);
	if (!parsed.success || /[\r\n]/.test(actualFrom))
		throw new Error("Invalid frozen sender for read receipt request.");
	return { "Disposition-Notification-To": parsed.data };
}

export type MailReadReceiptReport = {
	originalMessageId: string;
	finalRecipient: string;
	originalRecipient: string | null;
	action: "manual-action" | "automatic-action";
	sending: "mdn-sent-manually" | "mdn-sent-automatically";
	disposition: "displayed" | "deleted" | "dispatched" | "processed";
	modifiers: string[];
};

export function correlateReadReceipt(
	report: MailReadReceiptReport,
	context: {
		requested: boolean;
		originalMessageId: string;
		sendingAccountId: string | null;
		receivingAccountId: string | null;
		actualFrom: string;
		mailboxAddress: string;
		verifiedReceivingAliases?: readonly string[];
		reportFrom: string;
		recipients: readonly string[];
	},
) {
	const normalize = (value: string) => value.trim().toLowerCase();
	const id = context.originalMessageId.trim().replace(/^<|>$/g, "");
	if (!context.requested || report.originalMessageId !== id) return false;
	if (
		!context.sendingAccountId ||
		context.sendingAccountId !== context.receivingAccountId
	)
		return false;
	if (
		![context.mailboxAddress, ...(context.verifiedReceivingAliases ?? [])].some(
			(value) => normalize(value) === normalize(context.actualFrom),
		)
	)
		return false;
	const final = normalize(report.finalRecipient);
	const original = report.originalRecipient
		? normalize(report.originalRecipient)
		: final;
	return (
		normalize(context.reportFrom) === final &&
		context.recipients.some((value) => normalize(value) === original)
	);
}

export function parseReadReceiptReport(
	contentType: string,
	content: Uint8Array,
): MailReadReceiptReport | null {
	if (
		contentType.split(";", 1)[0]?.trim().toLowerCase() !==
			"message/disposition-notification" ||
		content.byteLength > 65_536
	)
		return null;
	const text = new TextDecoder("utf-8", { fatal: true });
	let decoded: string;
	try {
		decoded = text.decode(content);
	} catch {
		return null;
	}
	for (const character of decoded) {
		const code = character.charCodeAt(0);
		if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127)
			return null;
	}
	const lines = decoded.replace(/\r\n/g, "\n").split("\n");
	if (lines.length > 1000 || lines.some((line) => line.length > 998))
		return null;
	const fields = new Map<string, string>();
	let previous: string | undefined;
	for (const line of lines) {
		if (!line) continue;
		if (/^[ \t]/.test(line)) {
			if (!previous) return null;
			fields.set(previous, `${fields.get(previous)} ${line.trim()}`);
			continue;
		}
		const match = /^([A-Za-z0-9-]+):[ \t]*(.*)$/.exec(line);
		if (!match) return null;
		const key = match[1]?.toLowerCase();
		if (!key || fields.has(key) || fields.size >= 100) return null;
		fields.set(key, match[2] ?? "");
		previous = key;
	}
	const recipient = (value: string | undefined) => {
		const match = /^rfc822\s*;\s*(.+)$/i.exec(value ?? "");
		const parsed = email.safeParse(match?.[1]);
		return parsed.success ? parsed.data.toLowerCase() : null;
	};
	const finalRecipient = recipient(fields.get("final-recipient"));
	const originalRecipient = recipient(fields.get("original-recipient"));
	if (
		!finalRecipient ||
		(fields.has("original-recipient") && !originalRecipient)
	)
		return null;
	const message = /^<([^<>\s]+@[^<>\s]+)>$/.exec(
		fields.get("original-message-id")?.trim() ?? "",
	);
	if (!message?.[1] || message[1].length > 998) return null;
	const disposition =
		/^(manual-action|automatic-action)\s*\/\s*(mdn-sent-manually|mdn-sent-automatically)\s*;\s*(displayed|deleted|dispatched|processed)(?:\s*\/\s*([A-Za-z0-9!#$%&'*+\-.^_`{|}~]+(?:\s*,\s*[A-Za-z0-9!#$%&'*+\-.^_`{|}~]+)*))?\s*$/i.exec(
			fields.get("disposition") ?? "",
		);
	if (!disposition) return null;
	const action = disposition[1]?.toLowerCase();
	const sending = disposition[2]?.toLowerCase();
	const kind = disposition[3]?.toLowerCase();
	if (
		(action !== "manual-action" && action !== "automatic-action") ||
		(sending !== "mdn-sent-manually" && sending !== "mdn-sent-automatically") ||
		(kind !== "displayed" &&
			kind !== "deleted" &&
			kind !== "dispatched" &&
			kind !== "processed")
	)
		return null;
	return {
		originalMessageId: message[1],
		finalRecipient,
		originalRecipient,
		action,
		sending,
		disposition: kind,
		modifiers:
			disposition[4]?.split(",").map((value) => value.trim().toLowerCase()) ??
			[],
	};
}
