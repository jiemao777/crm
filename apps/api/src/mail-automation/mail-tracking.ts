import { randomBytes } from "node:crypto";
import type { Prisma } from "@crm/db";

export function mailTrackingBaseUrl(
	value = process.env.MAIL_TRACKING_PUBLIC_URL,
) {
	if (!value) return null;
	try {
		const url = new URL(value);
		if (url.username || url.password || url.search || url.hash) return null;
		if (
			url.protocol !== "https:" &&
			!(
				url.protocol === "http:" &&
				["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
			)
		)
			return null;
		return url;
	} catch {
		return null;
	}
}

export function prepareAttemptTracking(
	input: {
		userId: string;
		trackingRequested?: boolean;
		bodyHtml?: string | null;
		recipients: Prisma.InputJsonValue;
	},
	publicBaseUrl = process.env.MAIL_TRACKING_PUBLIC_URL,
): {
	bodyHtml: string | null;
	tracking: Prisma.MailTrackingUncheckedCreateWithoutAttemptInput | null;
} {
	const base = mailTrackingBaseUrl(publicBaseUrl);
	if (!input.trackingRequested || !base || !input.bodyHtml)
		return { bodyHtml: input.bodyHtml ?? null, tracking: null };
	const token = randomBytes(24).toString("hex");
	const url = new URL(`/api/mail-tracking/open/${token}.gif`, base).href;
	const pixel = `<img src="${url}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />`;
	const bodyHtml = /<\/body\s*>/i.test(input.bodyHtml)
		? input.bodyHtml.replace(/<\/body\s*>/i, `${pixel}</body>`)
		: `${input.bodyHtml}${pixel}`;
	return {
		bodyHtml,
		tracking: { userId: input.userId, token, recipients: input.recipients },
	};
}
