import type { Db } from "@crm/db";
import { desktopNewMailEnabled } from "@crm/db/mail-preferences";
import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { unreadInboxMessages } from "../mail/mail-unread";
import type { PushSubscriptionInput } from "./mail-push.contracts";
import {
	type MailPushConfiguration,
	MailPushTransport,
} from "./mail-push.transport";
import { isPushEndpoint } from "./mail-push-endpoint";

const REMOVE_FAILURES = 5;

export type NewMailPush = {
	threadId: string;
	fromEmail: string;
	fromName: string | null;
	subject: string | null;
};

@Injectable()
export class MailPushService {
	private readonly logger = new Logger(MailPushService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly transport: MailPushTransport,
	) {}

	configuration(): MailPushConfiguration | null {
		const publicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim();
		const privateKey = process.env.WEB_PUSH_PRIVATE_KEY?.trim();
		if (!publicKey || !privateKey) return null;
		const subject =
			process.env.WEB_PUSH_SUBJECT?.trim() || "mailto:no-reply@localhost";
		return { publicKey, privateKey, subject };
	}

	publicKey() {
		return this.configuration()?.publicKey ?? null;
	}

	async subscribe(
		userId: string,
		input: PushSubscriptionInput,
		userAgent?: string,
	) {
		if (!isPushEndpoint(input.endpoint))
			throw new BadRequestException("Unsupported push endpoint.");
		await this.db.mailPushSubscription.upsert({
			where: { endpoint: input.endpoint },
			create: {
				userId,
				endpoint: input.endpoint,
				p256dh: input.p256dh,
				auth: input.auth,
				slug: input.slug,
				userAgent: userAgent?.slice(0, 500) ?? null,
			},
			update: {
				userId,
				p256dh: input.p256dh,
				auth: input.auth,
				slug: input.slug,
				userAgent: userAgent?.slice(0, 500) ?? null,
				failures: 0,
			},
		});
		return { subscribed: true };
	}

	async unsubscribe(userId: string, endpoint: string) {
		await this.db.mailPushSubscription.deleteMany({
			where: { userId, endpoint },
		});
		return { subscribed: false };
	}

	async notifyNewMail(userId: string, mail: NewMailPush) {
		const configuration = this.configuration();
		if (!configuration) return 0;
		if (!(await this.desktopNewMailEnabled(userId))) return 0;
		const subscriptions = (
			await this.db.mailPushSubscription.findMany({
				where: { userId },
				select: {
					id: true,
					endpoint: true,
					p256dh: true,
					auth: true,
					slug: true,
				},
			})
		).filter((subscription) => isPushEndpoint(subscription.endpoint));
		if (!subscriptions.length) return 0;
		const unread = await unreadInboxMessages(this.db, userId);
		const title = mail.fromName?.trim() || mail.fromEmail;
		const body = mail.subject?.trim() || "无主题";
		let delivered = 0;
		await Promise.all(
			subscriptions.map(async (subscription) => {
				const payload = JSON.stringify({
					type: "newMail",
					title,
					body,
					unread,
					tag: `aicrm:mail:${mail.threadId}`,
					url: `/${encodeURIComponent(subscription.slug)}/mail?thread=${encodeURIComponent(mail.threadId)}`,
				});
				try {
					await this.transport.send(configuration, subscription, payload);
					delivered++;
				} catch (error) {
					await this.dropFailed(subscription.id, subscription.endpoint, error);
				}
			}),
		);
		return delivered;
	}

	private async desktopNewMailEnabled(userId: string) {
		const preference = await this.db.mailPreference.findUnique({
			where: { userId },
			select: { settings: true, updatedAt: true },
		});
		if (!preference) return desktopNewMailEnabled(undefined, undefined);
		const settings = preference.settings;
		if (!settings || typeof settings !== "object" || Array.isArray(settings))
			return false;
		const defaults = (settings as { defaults?: unknown }).defaults;
		if (!defaults || typeof defaults !== "object" || Array.isArray(defaults))
			return false;
		const stored = (defaults as { desktopNewMailNotifications?: unknown })
			.desktopNewMailNotifications;
		return desktopNewMailEnabled(
			typeof stored === "boolean" ? stored : undefined,
			preference.updatedAt,
		);
	}

	private async dropFailed(id: string, endpoint: string, error: unknown) {
		const status = (error as { statusCode?: unknown }).statusCode;
		if (status === 404 || status === 410) {
			await this.db.mailPushSubscription.deleteMany({ where: { id } });
			return;
		}
		this.logger.warn({
			operation: "mail.push.deliver",
			result: "failed",
			status: typeof status === "number" ? status : "unknown",
			endpoint: endpoint.slice(0, 120),
		});
		const updated = await this.db.mailPushSubscription.updateMany({
			where: { id },
			data: { failures: { increment: 1 } },
		});
		if (!updated.count) return;
		const row = await this.db.mailPushSubscription.findUnique({
			where: { id },
			select: { failures: true },
		});
		if (row && row.failures >= REMOVE_FAILURES)
			await this.db.mailPushSubscription.deleteMany({ where: { id } });
	}
}
