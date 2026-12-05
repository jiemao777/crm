import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db, type Prisma } from "@crm/db";
import { EmailDraftService } from "../src/google/email-draft.service";
import { MailSubmissionError } from "../src/zoho/mail-submission";
import type { ZohoMailDraft } from "../src/zoho/zoho-smtp.service";

const userId = `send-outcome-${Date.now()}`;
const input = {
	to: [{ email: "recipient@example.test" }],
	cc: [],
	bcc: [],
	subject: "fixture",
	body: "fixture",
};
beforeAll(async () => {
	await db.user.create({
		data: {
			id: userId,
			name: "Send outcome fixture",
			email: `${userId}@example.test`,
		},
	});
	await ensureWorkspaceMembership(userId);
});
afterAll(async () => {
	await db.user.delete({ where: { id: userId } });
});

function fakeSender(error?: Error) {
	let calls = 0;
	return {
		smtp: {
			send: async (_userId: string, draft: ZohoMailDraft) => {
				calls++;
				if (error) throw error;
				return { messageId: draft.messageId, from: "sender@example.test" };
			},
		},
		calls: () => calls,
	};
}

describe("draft send uncertainty", () => {
	for (const outcome of ["uncertain", "partial"] as const) {
		it(`locks ${outcome} submissions against retry and mutation`, async () => {
			const sender = fakeSender(new MailSubmissionError(outcome));
			const service = new EmailDraftService(
				db,
				sender.smtp as never,
				{} as never,
			);
			const draft = await service.save(input, userId);
			const attachment = await service.addAttachment(
				{ draftId: draft.id, filename: "fixture.txt", contentBase64: "YQ==" },
				userId,
			);
			await expect(service.send(draft.id, userId)).rejects.toThrow("locked");
			await expect(service.send(draft.id, userId)).rejects.toThrow("locked");
			await expect(
				service.save(
					{
						...input,
						draftId: draft.id,
						expectedContentVersion: draft.contentVersion,
					},
					userId,
				),
			).rejects.toThrow("locked");
			await expect(service.remove(draft.id, userId)).rejects.toThrow("locked");
			await expect(
				service.addAttachment(
					{ draftId: draft.id, filename: "late.txt", contentBase64: "YQ==" },
					userId,
				),
			).rejects.toThrow("locked");
			await expect(
				service.removeAttachment(
					{ draftId: draft.id, attachmentId: attachment.id },
					userId,
				),
			).rejects.toThrow("locked");
			expect(sender.calls()).toBe(1);
			expect((await service.get(draft.id, userId)).status).toBe("SENDING");
		});
	}

	it("does not persist raw transport errors or make unknown errors retryable", async () => {
		const sender = fakeSender(
			new Error(
				"password=PRIVATE_TOKEN body=PRIVATE_BODY recipient@private.test",
			),
		);
		const service = new EmailDraftService(
			db,
			sender.smtp as never,
			{} as never,
		);
		const draft = await service.save(input, userId);
		await expect(service.send(draft.id, userId)).rejects.toThrow("unknown");
		const stored = await service.get(draft.id, userId);
		expect(stored.status).toBe("SENDING");
		expect(stored.lastError).not.toContain("PRIVATE");
		expect(stored.lastError).not.toContain("private.test");
	});

	it("does not resend if SMTP accepted but persisting SENT failed", async () => {
		const sender = fakeSender();
		let armed = true;
		const delegate = new Proxy(db.emailDraft, {
			get(target, key) {
				if (key !== "updateMany") return Reflect.get(target, key);
				return async (args: Prisma.EmailDraftUpdateManyArgs) => {
					if (armed && args.data.status === "SENT") {
						armed = false;
						throw new Error("injected database failure");
					}
					return db.emailDraft.updateMany(args);
				};
			},
		});
		const client = new Proxy(db, {
			get: (target, key) =>
				key === "emailDraft" ? delegate : Reflect.get(target, key),
		});
		const service = new EmailDraftService(
			client,
			sender.smtp as never,
			{} as never,
		);
		const draft = await service.save(input, userId);
		await expect(service.send(draft.id, userId)).rejects.toThrow("accepted");
		await expect(service.send(draft.id, userId)).rejects.toThrow("accepted");
		expect(sender.calls()).toBe(1);
		const stored = await service.get(draft.id, userId);
		expect(stored.status).toBe("SENDING");
		expect(stored.lastError).toContain("Do not resend");
	});

	it("retains the committed send lock even when the error note cannot be persisted", async () => {
		const sender = fakeSender();
		const delegate = new Proxy(db.emailDraft, {
			get(target, key) {
				if (key === "update" || key === "updateMany")
					return async () => {
						throw new Error("database offline PRIVATE_TOKEN");
					};
				return Reflect.get(target, key);
			},
		});
		const receipts = new Proxy(db.emailSendAttempt, {
			get(target, key) {
				if (key === "update" || key === "updateMany")
					return async () => {
						throw new Error("database offline PRIVATE_TOKEN");
					};
				return Reflect.get(target, key);
			},
		});
		const client = new Proxy(db, {
			get: (target, key) =>
				key === "emailDraft"
					? delegate
					: key === "emailSendAttempt"
						? receipts
						: Reflect.get(target, key),
		});
		const service = new EmailDraftService(
			client,
			sender.smtp as never,
			{} as never,
		);
		const draft = await service.save(input, userId);
		await expect(service.send(draft.id, userId)).rejects.toThrow("accepted");
		expect((await service.get(draft.id, userId)).status).toBe("SENDING");
		await expect(service.send(draft.id, userId)).rejects.toThrow(
			"already being sent",
		);
		expect(sender.calls()).toBe(1);
	});

	it("retries only local recording for a confirmed SENT draft", async () => {
		const sender = fakeSender();
		let failRecord = true;
		const conversations = {
			recordOutbound: async () => {
				if (failRecord) throw new Error("record failure");
				return { threadId: "fixture-thread" };
			},
		};
		const service = new EmailDraftService(
			db,
			sender.smtp as never,
			conversations as never,
		);
		const draft = await service.save(input, userId);
		await expect(service.send(draft.id, userId)).rejects.toThrow("accepted");
		expect((await service.get(draft.id, userId)).status).toBe("SENT");
		failRecord = false;
		expect((await service.send(draft.id, userId)).status).toBe("SENT");
		expect(sender.calls()).toBe(1);
	});
});
