import type { GmailClient } from "./gmail.client";
import { type GmailPart, gmailReadReceiptParts } from "./mime";

export async function gmailReadReceiptAttachments(
	client: Pick<GmailClient, "getAttachment">,
	accessToken: string,
	messageId: string,
	payload: GmailPart | undefined,
) {
	const reports = gmailReadReceiptParts(payload);
	const pending = payload ? [{ part: payload, depth: 0 }] : [];
	let inspected = 0;
	let requested = 0;
	while (
		pending.length &&
		inspected < 1000 &&
		reports.length < 2 &&
		requested < 2
	) {
		const next = pending.pop();
		if (!next) break;
		inspected += 1;
		const { part, depth } = next;
		const body = part.body;
		if (
			part.mimeType?.split(";", 1)[0]?.trim().toLowerCase() ===
				"message/disposition-notification" &&
			body?.attachmentId &&
			!body.data &&
			(body.size === undefined ||
				(Number.isSafeInteger(body.size) &&
					body.size >= 0 &&
					body.size <= 65_536))
		) {
			requested += 1;
			const response = await client.getAttachment(
				accessToken,
				messageId,
				body.attachmentId,
			);
			if (response.outcome !== "ok")
				throw new Error(
					"Unavailable receipt attachment; cursor was not advanced.",
				);
			const data = response.data.data;
			if (!data || data.length > 90_000 || !/^[A-Za-z0-9_-]*={0,2}$/.test(data))
				throw new Error(
					"Incomplete receipt attachment; cursor was not advanced.",
				);
			const content = Buffer.from(data, "base64url");
			if (content.byteLength > 65_536) continue;
			if (
				response.data.size !== undefined &&
				response.data.size !== content.byteLength
			)
				throw new Error(
					"Receipt attachment size mismatch; cursor was not advanced.",
				);
			reports.push({
				filename: part.filename || "disposition-notification.txt",
				mimeType: part.mimeType,
				size: content.byteLength,
				content,
				contentId: null,
			});
		}
		if (depth < 20)
			for (const child of (part.parts ?? []).slice(
				0,
				Math.max(0, 1000 - inspected - pending.length),
			))
				pending.push({ part: child, depth: depth + 1 });
	}
	return reports;
}
