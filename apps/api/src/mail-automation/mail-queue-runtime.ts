import { mailSendingEnabled } from "../mail/mail-runtime";

export function mailSendQueueEnabled() {
	const configured = process.env.MAIL_SEND_QUEUE_ENABLED?.trim().toLowerCase();
	return (
		mailSendingEnabled() &&
		configured !== "false" &&
		(process.env.NODE_ENV !== "test" || configured === "true")
	);
}
