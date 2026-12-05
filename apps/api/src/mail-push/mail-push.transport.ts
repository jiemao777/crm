import { sendNotification, setVapidDetails } from "web-push";

export type MailPushConfiguration = {
	publicKey: string;
	privateKey: string;
	subject: string;
};

export type MailPushTarget = {
	endpoint: string;
	p256dh: string;
	auth: string;
};

export class MailPushTransport {
	private configured: string | null = null;

	async send(
		configuration: MailPushConfiguration,
		target: MailPushTarget,
		payload: string,
	): Promise<unknown> {
		if (this.configured !== configuration.publicKey) {
			setVapidDetails(
				configuration.subject,
				configuration.publicKey,
				configuration.privateKey,
			);
			this.configured = configuration.publicKey;
		}
		return sendNotification(
			{
				endpoint: target.endpoint,
				keys: { p256dh: target.p256dh, auth: target.auth },
			},
			payload,
			{ TTL: 3600, urgency: "high" },
		);
	}
}
