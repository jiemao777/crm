import { isEmail } from "class-validator";
import nodemailer from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import {
	assertSubmissionAccepted,
	classifySubmissionError,
	MailSubmissionError,
} from "../zoho/mail-submission";

export function customerPoolNotificationMailConfiguration(
	env: Record<string, string | undefined>,
) {
	const host = env.CUSTOMER_NOTIFICATION_SMTP_HOST?.trim();
	const from = env.CUSTOMER_NOTIFICATION_FROM?.trim();
	const port = Number(env.CUSTOMER_NOTIFICATION_SMTP_PORT || "587");
	const user = env.CUSTOMER_NOTIFICATION_SMTP_USER;
	const pass = env.CUSTOMER_NOTIFICATION_SMTP_PASSWORD;
	if (
		env.MAIL_SENDING_ENABLED?.toLowerCase() === "false" ||
		!host ||
		!from ||
		!isEmail(from) ||
		!Number.isInteger(port) ||
		port < 1 ||
		port > 65535 ||
		!!user !== !!pass
	)
		return null;
	return {
		host,
		port,
		from,
		...(user && pass ? { auth: { user, pass } } : {}),
	};
}

type MailConfiguration = NonNullable<
	ReturnType<typeof customerPoolNotificationMailConfiguration>
>;
type Transport = Pick<nodemailer.Transporter, "sendMail" | "close">;

export async function sendCustomerPoolNotificationMail(
	configuration: MailConfiguration,
	message: { id: string; recipient: string; companyName: string; date: Date },
	factory: (options: SMTPTransport.Options) => Transport = (options) =>
		nodemailer.createTransport(options),
) {
	if (
		!isEmail(message.recipient) ||
		!/^[A-Za-z0-9-]+$/.test(message.id) ||
		!Number.isFinite(message.date.getTime())
	)
		throw new MailSubmissionError("rejected");
	const transport = factory({
		host: configuration.host,
		port: configuration.port,
		secure: configuration.port === 465,
		requireTLS: configuration.port !== 465,
		auth: configuration.auth,
		connectionTimeout: 15_000,
		greetingTimeout: 15_000,
		socketTimeout: 30_000,
	});
	try {
		const result = await transport.sendMail({
			from: configuration.from,
			to: message.recipient,
			envelope: { from: configuration.from, to: [message.recipient] },
			messageId: `<crm-pool-${message.id}@${configuration.from.split("@")[1]}>`,
			date: message.date,
			subject: "客户即将移入公海提醒",
			text: `您负责的客户「${message.companyName}」已进入自动移入公海的提前提醒范围。请及时跟进并记录联系情况。具体移入条件请查看客户设置。\n\n提醒编号：${message.id}`,
		});
		assertSubmissionAccepted(result);
		return { accepted: true as const };
	} catch (error) {
		throw error instanceof MailSubmissionError
			? error
			: new MailSubmissionError(classifySubmissionError(error));
	} finally {
		try {
			transport.close();
		} catch {}
	}
}
