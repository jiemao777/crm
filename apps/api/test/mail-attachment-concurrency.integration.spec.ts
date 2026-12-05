import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ensureWorkspaceMembership } from "@crm/auth";
import { type Db, db, type Prisma } from "@crm/db";
import {
	EmailDraftService,
	MAX_MESSAGE_BYTES,
} from "../src/google/email-draft.service";
import type { ZohoMailDraft } from "../src/zoho/zoho-smtp.service";

const userId = `attachment-concurrency-${Date.now()}`;
const otherUserId = `${userId}-other`;
const input = {
	to: [{ email: "recipient@example.test" }],
	cc: [],
	bcc: [],
	subject: "original",
	body: "original",
};
const service = new EmailDraftService(db, {} as never, {} as never);
const small = {
	filename: "fixture.txt",
	contentBase64: Buffer.from("fixture").toString("base64"),
};

beforeAll(async () => {
	await db.user.create({
		data: {
			id: userId,
			name: "Attachment fixture",
			email: `${userId}@example.test`,
		},
	});
	await ensureWorkspaceMembership(userId);
	await db.user.create({
		data: {
			id: otherUserId,
			name: "Other fixture",
			email: `${otherUserId}@example.test`,
		},
	});
	await ensureWorkspaceMembership(otherUserId);
});

afterAll(async () => {
	await db.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
});

function afterDraftRead(afterRead: () => Promise<void>): Db {
	const delegate = new Proxy(db.emailDraft, {
		get(target, key) {
			if (key !== "findFirst") return Reflect.get(target, key);
			return async (args: Prisma.EmailDraftFindFirstArgs) => {
				const row = await db.emailDraft.findFirst(args);
				await afterRead();
				return row;
			};
		},
	});
	return new Proxy(db, {
		get: (target, key) =>
			key === "emailDraft" ? delegate : Reflect.get(target, key),
	});
}

function failAfterAttachmentWrite(operation: "create" | "deleteMany"): Db {
	function wrap(client: Prisma.TransactionClient) {
		const delegate = new Proxy(client.emailDraftAttachment, {
			get(target, key) {
				if (key !== operation) return Reflect.get(target, key);
				if (operation === "create")
					return async (args: Prisma.EmailDraftAttachmentCreateArgs) => {
						await client.emailDraftAttachment.create(args);
						throw new Error("injected attachment write failure");
					};
				return async (args: Prisma.EmailDraftAttachmentDeleteManyArgs) => {
					await client.emailDraftAttachment.deleteMany(args);
					throw new Error("injected attachment write failure");
				};
			},
		});
		return new Proxy(client, {
			get: (target, key) =>
				key === "emailDraftAttachment" ? delegate : Reflect.get(target, key),
		});
	}
	const wrapped = wrap(db);
	return new Proxy(db, {
		get(target, key) {
			if (key === "$transaction")
				return (work: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
					db.$transaction((tx) => work(wrap(tx)));
			if (key === "emailDraftAttachment") return wrapped.emailDraftAttachment;
			return Reflect.get(target, key);
		},
	});
}

function sender(client: Db = db) {
	const sent: ZohoMailDraft[] = [];
	const smtp = {
		send: async (_user: string, draft: ZohoMailDraft) => {
			sent.push(draft);
			return { messageId: draft.messageId, from: "sender@example.test" };
		},
	};
	const conversations = {
		recordOutbound: async () => ({ threadId: "fixture-thread" }),
	};
	return {
		service: new EmailDraftService(
			client,
			smtp as never,
			conversations as never,
		),
		sent,
	};
}

describe("attachment and send snapshots", () => {
	it("serializes concurrent uploads before checking total attachment size", async () => {
		const draft = await service.save(input, userId);
		await db.emailDraftAttachment.create({
			data: {
				draftId: draft.id,
				filename: "limit-fixture.bin",
				size: MAX_MESSAGE_BYTES - 10,
				content: new Uint8Array(),
			},
		});
		let reads = 0;
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const client = afterDraftRead(async () => {
			if (++reads === 2) release();
			await gate;
		});
		const racing = new EmailDraftService(client, {} as never, {} as never);
		const results = await Promise.allSettled([
			racing.addAttachment(
				{ draftId: draft.id, ...small, filename: "first-fixture.txt" },
				userId,
			),
			racing.addAttachment({ draftId: draft.id, ...small }, userId),
		]);
		expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
		const total = await db.emailDraftAttachment.aggregate({
			where: { draftId: draft.id },
			_sum: { size: true },
		});
		expect(total._sum.size).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
	});

	it("rolls back an inserted attachment and draft metadata on failure", async () => {
		const draft = await service.save(input, userId);
		const original = await db.emailDraft.update({
			where: { id: draft.id },
			data: { status: "FAILED", lastError: "previous failure" },
		});
		const failing = new EmailDraftService(
			failAfterAttachmentWrite("create"),
			{} as never,
			{} as never,
		);
		await expect(
			failing.addAttachment({ draftId: draft.id, ...small }, userId),
		).rejects.toThrow("injected attachment write failure");
		expect(
			await db.emailDraftAttachment.count({ where: { draftId: draft.id } }),
		).toBe(0);
		const stored = await db.emailDraft.findUniqueOrThrow({
			where: { id: draft.id },
		});
		expect(stored.status).toBe("FAILED");
		expect(stored.lastError).toBe("previous failure");
		expect(stored.updatedAt).toEqual(original.updatedAt);
	});

	it("rolls back attachment deletion and draft metadata together", async () => {
		const draft = await service.save(input, userId);
		const attachment = await service.addAttachment(
			{ draftId: draft.id, ...small },
			userId,
		);
		const original = await db.emailDraft.update({
			where: { id: draft.id },
			data: { status: "FAILED", lastError: "previous failure" },
		});
		const failing = new EmailDraftService(
			failAfterAttachmentWrite("deleteMany"),
			{} as never,
			{} as never,
		);
		await expect(
			failing.removeAttachment(
				{ draftId: draft.id, attachmentId: attachment.id },
				userId,
			),
		).rejects.toThrow("injected attachment write failure");
		expect(
			await db.emailDraftAttachment.count({ where: { id: attachment.id } }),
		).toBe(1);
		const stored = await db.emailDraft.findUniqueOrThrow({
			where: { id: draft.id },
		});
		expect(stored.status).toBe("FAILED");
		expect(stored.lastError).toBe("previous failure");
		expect(stored.updatedAt).toEqual(original.updatedAt);
	});

	it("keeps another user's attachments private on mutation paths", async () => {
		const draft = await service.save(input, userId);
		const attachment = await service.addAttachment(
			{ draftId: draft.id, ...small },
			userId,
		);
		await expect(
			service.addAttachment({ draftId: draft.id, ...small }, otherUserId),
		).rejects.toThrow("Draft not found");
		await expect(
			service.removeAttachment(
				{ draftId: draft.id, attachmentId: attachment.id },
				otherUserId,
			),
		).rejects.toThrow("Draft not found");
		expect(
			await db.emailDraftAttachment.count({ where: { draftId: draft.id } }),
		).toBe(1);
	});

	it("commits the claim before SMTP and refuses concurrent mutations and duplicate send", async () => {
		const draft = await service.save(input, userId);
		const attachment = await service.addAttachment(
			{ draftId: draft.id, ...small },
			userId,
		);
		let entered!: () => void;
		let release!: () => void;
		const atSmtp = new Promise<void>((resolve) => {
			entered = resolve;
		});
		const resume = new Promise<void>((resolve) => {
			release = resolve;
		});
		let calls = 0;
		const smtp = {
			send: async (_user: string, message: ZohoMailDraft) => {
				calls++;
				entered();
				await resume;
				return { messageId: message.messageId, from: "sender@example.test" };
			},
		};
		const sending = new EmailDraftService(
			db,
			smtp as never,
			{ recordOutbound: async () => ({ threadId: "fixture-thread" }) } as never,
		);
		const pending = sending.send(draft.id, userId);
		try {
			await Promise.race([
				atSmtp,
				pending.then(() => {
					throw new Error("SMTP was not entered");
				}),
			]);
			expect(
				(await db.emailDraft.findUniqueOrThrow({ where: { id: draft.id } }))
					.status,
			).toBe("SENDING");
			await expect(
				service.addAttachment({ draftId: draft.id, ...small }, userId),
			).rejects.toThrow();
			await expect(
				service.removeAttachment(
					{ draftId: draft.id, attachmentId: attachment.id },
					userId,
				),
			).rejects.toThrow();
			await expect(
				service.save(
					{
						...input,
						draftId: draft.id,
						expectedContentVersion: draft.contentVersion,
						body: "late",
					},
					userId,
				),
			).rejects.toThrow();
			await expect(service.remove(draft.id, userId)).rejects.toThrow();
			await expect(sending.send(draft.id, userId)).rejects.toThrow();
			expect(calls).toBe(1);
		} finally {
			release();
			await pending;
		}
	});

	it("sends the content and attachments committed before the send claim", async () => {
		const draft = await service.save(input, userId);
		const removed = await service.addAttachment(
			{ draftId: draft.id, ...small, filename: "removed.txt" },
			userId,
		);
		let armed = true;
		const client = afterDraftRead(async () => {
			if (!armed) return;
			armed = false;
			await service.save(
				{
					...input,
					draftId: draft.id,
					expectedContentVersion: draft.contentVersion,
					body: "latest body",
					to: [{ email: "latest@example.test" }],
				},
				userId,
			);
			await service.removeAttachment(
				{ draftId: draft.id, attachmentId: removed.id },
				userId,
			);
			await service.addAttachment(
				{ draftId: draft.id, ...small, filename: "latest.txt" },
				userId,
			);
		});
		const sending = sender(client);
		await sending.service.send(draft.id, userId);
		expect(sending.sent).toHaveLength(1);
		expect(sending.sent[0]?.body).toBe("latest body");
		expect(sending.sent[0]?.to).toEqual(["latest@example.test"]);
		expect(sending.sent[0]?.attachments?.map((a) => a.filename)).toEqual([
			"latest.txt",
		]);
	});

	it("revalidates references from the claimed snapshot and rolls back an invalid claim", async () => {
		const draft = await service.save(input, userId);
		let armed = true;
		const client = afterDraftRead(async () => {
			if (!armed) return;
			armed = false;
			await db.emailDraft.update({
				where: { id: draft.id },
				data: { inReplyTo: "<not-owned@example.test>" },
			});
		});
		const sending = sender(client);
		await expect(sending.service.send(draft.id, userId)).rejects.toThrow();
		expect(sending.sent).toHaveLength(0);
		expect(
			(await db.emailDraft.findUniqueOrThrow({ where: { id: draft.id } }))
				.status,
		).toBe("DRAFT");
	});

	it("does not call SMTP or leave a claim when the latest recipient list is empty", async () => {
		const draft = await service.save(input, userId);
		let armed = true;
		const client = afterDraftRead(async () => {
			if (!armed) return;
			armed = false;
			await service.save(
				{
					...input,
					draftId: draft.id,
					expectedContentVersion: draft.contentVersion,
					to: [],
				},
				userId,
			);
		});
		const sending = sender(client);
		await expect(sending.service.send(draft.id, userId)).rejects.toThrow(
			"recipient",
		);
		expect(sending.sent).toHaveLength(0);
		expect(
			(await db.emailDraft.findUniqueOrThrow({ where: { id: draft.id } }))
				.status,
		).toBe("DRAFT");
	});
});
