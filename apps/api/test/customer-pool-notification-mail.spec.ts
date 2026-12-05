import { expect, test } from "bun:test";
import type nodemailer from "nodemailer";
import {
	customerPoolNotificationMailConfiguration,
	sendCustomerPoolNotificationMail,
} from "../src/companies/customer-pool-notification-mail";
import { MailSubmissionError } from "../src/zoho/mail-submission";

const env = {
	CUSTOMER_NOTIFICATION_SMTP_HOST: "smtp.example.test",
	CUSTOMER_NOTIFICATION_FROM: "system@example.test",
};
const message = {
	id: "fixture-1",
	recipient: "recipient@example.test",
	companyName: "隔离客户",
	date: new Date("2026-10-09T00:00:00Z"),
};

test("customer reminder SMTP is unavailable without complete optional settings", () => {
	expect(customerPoolNotificationMailConfiguration({})).toBeNull();
	expect(
		customerPoolNotificationMailConfiguration({
			...env,
			CUSTOMER_NOTIFICATION_SMTP_USER: "user",
		}),
	).toBeNull();
	expect(
		customerPoolNotificationMailConfiguration({
			...env,
			CUSTOMER_NOTIFICATION_SMTP_PORT: "invalid",
		}),
	).toBeNull();
	expect(
		customerPoolNotificationMailConfiguration({
			...env,
			MAIL_SENDING_ENABLED: "false",
		}),
	).toBeNull();
	expect(customerPoolNotificationMailConfiguration(env)?.port).toBe(587);
});

test("system reminders freeze the message identity and target one explicit recipient", async () => {
	const config = customerPoolNotificationMailConfiguration(env);
	if (!config) throw new Error("Missing isolated mail configuration");
	let closed = 0;
	let payload: nodemailer.SendMailOptions | undefined;
	expect(
		await sendCustomerPoolNotificationMail(config, message, (options) => {
			expect(options).toHaveProperty("requireTLS", true);
			return {
				sendMail: async (value: nodemailer.SendMailOptions) => {
					payload = value;
					return {
						accepted: [message.recipient],
						rejected: [],
						response: "250 accepted",
					};
				},
				close: () => {
					closed++;
				},
			} as unknown as nodemailer.Transporter;
		}),
	).toEqual({ accepted: true });
	expect(payload).toHaveProperty("envelope", {
		from: env.CUSTOMER_NOTIFICATION_FROM,
		to: [message.recipient],
	});
	expect(payload).toHaveProperty(
		"messageId",
		"<crm-pool-fixture-1@example.test>",
	);
	expect(payload).toHaveProperty("date", message.date);
	expect(closed).toBe(1);
});

test("unknown post-DATA reminder results remain uncertain and do not expose raw transport errors", async () => {
	const config = customerPoolNotificationMailConfiguration(env);
	if (!config) throw new Error("Missing isolated mail configuration");
	let closed = 0;
	try {
		await sendCustomerPoolNotificationMail(
			config,
			message,
			() =>
				({
					sendMail: async () => {
						throw Object.assign(new Error("isolated-secret"), {
							command: "DATA",
							code: "ETIMEDOUT",
						});
					},
					close: () => {
						closed++;
					},
				}) as unknown as nodemailer.Transporter,
		);
		throw new Error("Expected uncertain submission");
	} catch (error) {
		expect(error).toBeInstanceOf(MailSubmissionError);
		expect(error).toHaveProperty("outcome", "uncertain");
		expect(error instanceof Error ? error.message : "").not.toContain(
			"isolated-secret",
		);
	}
	expect(closed).toBe(1);
});
