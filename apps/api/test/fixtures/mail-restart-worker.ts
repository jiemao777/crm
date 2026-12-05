import { db } from "@crm/db";
import nodemailer from "nodemailer";
import { EmailDraftService } from "../../src/google/email-draft.service";
import { compileMail } from "../../src/zoho/mail-mime";
import {
	assertSubmissionAccepted,
	classifySubmissionError,
	MailSubmissionError,
} from "../../src/zoho/mail-submission";
import type { ZohoMailDraft } from "../../src/zoho/zoho-smtp.service";
import { requireOwnedMailDatabase } from "../support/owned-mail-database";

const [userId, draftId, portValue, mode] = process.argv.slice(2);
requireOwnedMailDatabase();
const port = Number(portValue);
if (
	!userId?.startsWith("restart-") ||
	!draftId ||
	!Number.isInteger(port) ||
	port < 1 ||
	port > 65535
)
	throw new Error("Isolated restart fixture required");
const smtp = {
	send: async (_userId: string, draft: ZohoMailDraft) => {
		const transport = nodemailer.createTransport({
			host: "127.0.0.1",
			port,
			secure: false,
			ignoreTLS: true,
			connectionTimeout: 5000,
			socketTimeout: 120000,
		});
		try {
			const compiled = await compileMail({
				from: "sender@example.test",
				to: draft.to,
				cc: draft.cc,
				subject: draft.subject,
				text: draft.body,
				date: draft.date,
				messageId: draft.messageId,
				attachments: draft.attachments?.map((file) => ({
					...file,
					contentType: file.contentType ?? undefined,
				})),
			});
			const info = await transport.sendMail({
				raw: compiled.raw,
				envelope: {
					from: "sender@example.test",
					to: [...draft.to, ...(draft.cc ?? []), ...(draft.bcc ?? [])],
				},
			});
			assertSubmissionAccepted(info);
			return {
				messageId: info.messageId,
				from: "sender@example.test",
				to: draft.to,
				subject: draft.subject,
				accepted: info.accepted,
				rejected: info.rejected,
			};
		} catch (error) {
			throw error instanceof MailSubmissionError
				? error
				: new MailSubmissionError(classifySubmissionError(error));
		} finally {
			transport.close();
		}
	},
};
const conversations = {
	recordOutbound: async () => {
		console.log(JSON.stringify({ event: "archive-entered" }));
		if (mode === "archive-hold") await new Promise<void>(() => {});
		return { threadId: "restart-fixture-recorded" };
	},
};
const service = new EmailDraftService(
	db,
	smtp as never,
	conversations as never,
);
try {
	const result = await service.send(draftId, userId);
	console.log(JSON.stringify({ event: "finished", result }));
} catch (error) {
	console.log(
		JSON.stringify({
			event: "blocked",
			message: error instanceof Error ? error.message : "Blocked",
		}),
	);
} finally {
	await db.$disconnect();
}
