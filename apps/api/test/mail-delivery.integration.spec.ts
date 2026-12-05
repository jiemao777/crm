import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db, type Prisma } from "@crm/db";
import { EmailDraftService } from "../src/google/email-draft.service";
import { MailDelivery } from "../src/mail/mail-delivery";
import { MailSubmissionError } from "../src/zoho/mail-submission";
import type { ZohoMailDraft } from "../src/zoho/zoho-smtp.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const prefix = `ledger-${Date.now()}`;
const owner = `${prefix}-owner`;
const other = `${prefix}-other`;
const input = {
	to: [{ email: "buyer@example.test" }],
	cc: [],
	bcc: [],
	subject: "Frozen fixture",
	body: "Original body",
};

beforeAll(async () => {
	requireOwnedMailDatabase();
	for (const id of [owner, other]) {
		await db.user.create({
			data: { id, name: "Ledger fixture", email: `${id}@example.test` },
		});
		await ensureWorkspaceMembership(id);
	}
	await db.zohoMailbox.create({
		data: {
			userId: owner,
			email: "sender@example.test",
			host: "imap.zoho.com",
			encryptedPassword: "fixture-not-a-credential",
		},
	});
});
afterAll(async () => {
	await db.emailThread.deleteMany({
		where: { rootMessageId: { startsWith: prefix } },
	});
	await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
});

function fixture(failure: Error | null = new MailSubmissionError("uncertain")) {
	let calls = 0;
	const recorded: Array<Record<string, unknown>> = [];
	const conversations = {
		recordOutbound: async (snapshot: Record<string, unknown>) => {
			recorded.push(snapshot);
			return { threadId: `${prefix}-recorded` };
		},
	};
	const sender = {
		send: async (_user: string, draft: ZohoMailDraft) => {
			calls++;
			if (failure) throw failure;
			return {
				messageId: draft.messageId,
				from: "sender@example.test",
				accepted: ["buyer@example.test"],
				rejected: [],
			};
		},
	};
	return {
		service: new EmailDraftService(db, sender as never, conversations as never),
		delivery: new MailDelivery(db, conversations as never),
		recorded,
		calls: () => calls,
		succeed: () => {
			failure = null;
		},
	};
}
async function latest(draftId: string) {
	const draft = await db.emailDraft.findUniqueOrThrow({
		where: { id: draftId },
	});
	if (!draft.currentAttemptId) throw new Error("Expected a current attempt");
	return db.emailSendAttempt.findUniqueOrThrow({
		where: { id: draft.currentAttemptId },
	});
}

describe("durable delivery recovery", () => {
	it("allows bounded slow snapshot persistence without losing the committed uncertainty lock", async () => {
		let armed = false;
		const client = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (
					callback: (tx: Prisma.TransactionClient) => Promise<unknown>,
					options: {
						isolationLevel?: "ReadCommitted";
						timeout?: number;
						maxWait?: number;
					},
				) =>
					db.$transaction(async (tx) => {
						const result = await callback(tx);
						if (armed) {
							armed = false;
							await tx.$executeRaw`SELECT pg_sleep(5.2)`;
						}
						return result;
					}, options);
			},
		});
		let calls = 0;
		const slowService = new EmailDraftService(
			client,
			{
				send: async () => {
					calls++;
					throw new MailSubmissionError("uncertain");
				},
			} as never,
			{} as never,
		);
		const draft = await slowService.save(input, owner);
		armed = true;
		await expect(slowService.send(draft.id, owner)).rejects.toThrow("unknown");
		expect(calls).toBe(1);
		expect((await latest(draft.id)).outcome).toBe("UNKNOWN");
		expect((await slowService.get(draft.id, owner)).status).toBe("SENDING");
	}, 20000);
	it("requires a stale interrupted submission to be checked before any manual release", async () => {
		const f = fixture();
		const draft = await f.service.save(input, owner);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow();
		const attempt = await latest(draft.id);
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { outcome: "SUBMITTING" },
		});
		await expect(
			f.delivery.recover(
				{ attemptId: attempt.id, version: attempt.version, action: "check" },
				owner,
			),
		).rejects.toThrow("still be active");
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { startedAt: new Date(Date.now() - 11 * 60 * 1000) },
		});
		await expect(
			f.delivery.recover(
				{
					attemptId: attempt.id,
					version: attempt.version,
					action: "release",
					acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
				},
				owner,
			),
		).rejects.toThrow("Check the interrupted");
		const result = await f.delivery.recover(
			{ attemptId: attempt.id, version: attempt.version, action: "check" },
			owner,
		);
		expect(result).toMatchObject({ outcome: "CHECKED", found: false });
		expect((await latest(draft.id)).outcome).toBe("UNKNOWN");
		expect((await f.service.get(draft.id, owner)).status).toBe("SENDING");
		expect(f.calls()).toBe(1);
	});
	it("keeps sender, content and binary snapshots private to the owner", async () => {
		const f = fixture();
		const draft = await f.service.save(input, owner);
		await f.service.addAttachment(
			{
				draftId: draft.id,
				filename: "original.bin",
				contentBase64: "AAECAw==",
			},
			owner,
		);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow("unknown");
		const attempt = await latest(draft.id);
		const snapshot = await f.delivery.detail(attempt.id, owner);
		expect(snapshot.body).toBe(input.body);
		expect(snapshot.fromEmail).toBe("sender@example.test");
		expect(snapshot.attachments).toHaveLength(1);
		const file = snapshot.attachments[0];
		if (!file) throw new Error("Snapshot file missing");
		expect(
			(await f.delivery.attachment(attempt.id, file.id, owner)).content,
		).toEqual(Buffer.from([0, 1, 2, 3]));
		await expect(f.delivery.detail(attempt.id, other)).rejects.toThrow(
			"not found",
		);
		await expect(
			f.delivery.attachment(attempt.id, file.id, other),
		).rejects.toThrow("not found");
		await expect(f.delivery.history(other, attempt.id)).rejects.toThrow(
			"not found",
		);
		await expect(
			f.delivery.recover(
				{
					attemptId: attempt.id,
					version: attempt.version,
					action: "release",
					acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
				},
				other,
			),
		).rejects.toThrow("not found");
		expect(f.calls()).toBe(1);
	});

	it("requires explicit risk acknowledgment and rejects stale recovery decisions", async () => {
		const f = fixture();
		const draft = await f.service.save(input, owner);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow();
		const attempt = await latest(draft.id);
		await expect(
			f.delivery.recover(
				{ attemptId: attempt.id, version: attempt.version, action: "release" },
				owner,
			),
		).rejects.toThrow("explicit");
		expect((await latest(draft.id)).version).toBe(attempt.version);
		await f.delivery.recover(
			{ attemptId: attempt.id, version: attempt.version, action: "check" },
			owner,
		);
		await expect(
			f.delivery.recover(
				{
					attemptId: attempt.id,
					version: attempt.version,
					action: "release",
					acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
				},
				owner,
			),
		).rejects.toThrow("changed");
		const checked = await latest(draft.id);
		await f.delivery.recover(
			{
				attemptId: checked.id,
				version: checked.version,
				action: "release",
				acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
			},
			owner,
		);
		expect((await f.service.get(draft.id, owner)).status).toBe("DRAFT");
		expect(f.calls()).toBe(1);
	});

	it("uses a fresh Message-ID on an explicitly rejected retry and never resends an accepted attempt", async () => {
		const f = fixture(new MailSubmissionError("rejected"));
		const draft = await f.service.save(input, owner);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow(
			"did not accept",
		);
		const rejected = await latest(draft.id);
		f.succeed();
		await f.service.send(draft.id, owner);
		const accepted = await latest(draft.id);
		expect(accepted.messageId).not.toBe(rejected.messageId);
		expect(accepted.outcome).toBe("ACCEPTED");
		await f.service.send(draft.id, owner);
		expect(f.calls()).toBe(2);
		expect(f.recorded).toHaveLength(1);
	});

	it("creates only a reviewed draft for exact rejected recipients, retaining Bcc and attachments", async () => {
		const f = fixture(
			new MailSubmissionError("partial", {
				accepted: ["accepted@example.test"],
				rejected: ["rejected@example.test", "blind@example.test"],
			}),
		);
		const draft = await f.service.save(
			{
				...input,
				to: [
					{ email: "accepted@example.test" },
					{ email: "rejected@example.test" },
				],
				bcc: [{ email: "blind@example.test" }],
				urgent: true,
				markPending: true,
				privateNote: "Retry fixture note",
			},
			owner,
		);
		await f.service.addAttachment(
			{ draftId: draft.id, filename: "fixture.txt", contentBase64: "YQ==" },
			owner,
		);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow(
			"some recipients",
		);
		const attempt = await latest(draft.id);
		await expect(
			f.delivery.recover(
				{
					attemptId: attempt.id,
					version: attempt.version,
					action: "release",
					acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
				},
				owner,
			),
		).rejects.toThrow("whole draft");
		const retry = await f.delivery.recover(
			{
				attemptId: attempt.id,
				version: attempt.version,
				action: "retry-rejected",
			},
			owner,
		);
		if (!("outcome" in retry) || retry.outcome !== "DRAFT_CREATED")
			throw new Error("Expected retry draft");
		const saved = await f.service.get(retry.draftId, owner);
		expect(saved.to.map((a) => a.email)).toEqual(["rejected@example.test"]);
		expect(saved.bcc.map((a) => a.email)).toEqual(["blind@example.test"]);
		expect(saved).toMatchObject({
			urgent: true,
			markPending: true,
			privateNote: "Retry fixture note",
		});
		expect(saved.attachments).toHaveLength(1);
		const current = await latest(draft.id);
		await expect(
			f.delivery.recover(
				{
					attemptId: current.id,
					version: current.version,
					action: "retry-rejected",
				},
				owner,
			),
		).rejects.toThrow("already exists");
		await f.delivery.recover(
			{
				attemptId: current.id,
				version: current.version,
				action: "resolve-partial",
				acknowledgment: "HANDLED_PARTIAL_RECIPIENTS",
			},
			owner,
		);
		expect(
			(await f.service.list(owner)).some((row) => row.id === draft.id),
		).toBe(false);
		expect(f.calls()).toBe(1);
	});

	it("does not let a late receipt overwrite a newer draft and archives the original frozen bytes", async () => {
		const f = fixture();
		const draft = await f.service.save(input, owner);
		const file = await f.service.addAttachment(
			{ draftId: draft.id, filename: "old.txt", contentBase64: "YQ==" },
			owner,
		);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow();
		const old = await latest(draft.id);
		await f.delivery.recover(
			{
				attemptId: old.id,
				version: old.version,
				action: "release",
				acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
			},
			owner,
		);
		await f.service.save(
			{
				...input,
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				body: "New content",
			},
			owner,
		);
		await f.service.removeAttachment(
			{ draftId: draft.id, attachmentId: file.id },
			owner,
		);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow();
		const current = await latest(draft.id);
		await f.delivery.settle(old.id, {
			messageId: old.messageId,
			from: "sender@example.test",
			to: ["buyer@example.test"],
			subject: input.subject,
			accepted: ["buyer@example.test"],
			rejected: [],
		});
		await f.delivery.archive(old.id, owner);
		expect((await latest(draft.id)).id).toBe(current.id);
		expect((await f.service.get(draft.id, owner)).status).toBe("SENDING");
		expect(f.recorded[0]?.body).toBe("Original body");
		expect(f.recorded[0]?.attachments).toEqual([
			{
				filename: "old.txt",
				mimeType: null,
				contentId: null,
				size: 1,
				content: Buffer.from("a"),
			},
		]);
		expect(f.calls()).toBe(2);
	});

	it("a late partial receipt cannot use legacy SENT fallback to record full acceptance", async () => {
		const f = fixture();
		const draft = await f.service.save(input, owner);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow();
		const attempt = await latest(draft.id);
		await f.delivery.recover(
			{
				attemptId: attempt.id,
				version: attempt.version,
				action: "confirm-sent",
				acknowledgment: "VERIFIED_ALL_RECIPIENTS",
			},
			owner,
		);
		await f.delivery.settle(
			attempt.id,
			new MailSubmissionError("partial", {
				accepted: ["buyer@example.test"],
				rejected: ["other@example.test"],
			}),
		);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow(
			"result changed",
		);
		expect(f.recorded).toHaveLength(1);
		expect(f.calls()).toBe(1);
	});

	it("never downgrades confirmed acceptance because a late transport error is uncertain", async () => {
		const f = fixture();
		const draft = await f.service.save(input, owner);
		await expect(f.service.send(draft.id, owner)).rejects.toThrow();
		const attempt = await latest(draft.id);
		await f.delivery.recover(
			{
				attemptId: attempt.id,
				version: attempt.version,
				action: "confirm-sent",
				acknowledgment: "VERIFIED_ALL_RECIPIENTS",
			},
			owner,
		);
		await f.delivery.settle(attempt.id, new MailSubmissionError("uncertain"));
		expect((await latest(draft.id)).outcome).toBe("ACCEPTED");
		expect((await f.service.get(draft.id, owner)).status).toBe("SENT");
		expect(f.calls()).toBe(1);
	});
});
