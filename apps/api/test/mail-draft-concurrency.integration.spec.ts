import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db, type Prisma } from "@crm/db";
import { EmailDraftService } from "../src/google/email-draft.service";

const userId = `draft-concurrency-${Date.now()}`;
const service = new EmailDraftService(db, {} as never, {} as never);
const input = {
	to: [],
	cc: [],
	bcc: [],
	subject: "original",
	body: "original",
};

beforeAll(async () => {
	await db.user.create({
		data: {
			id: userId,
			name: "Draft fixture",
			email: `${userId}@example.test`,
		},
	});
	await ensureWorkspaceMembership(userId);
});

afterAll(async () => {
	await db.user.delete({ where: { id: userId } });
});

describe("draft mutation races", () => {
	it("does not overwrite a send claim made after the save status check", async () => {
		const draft = await service.save(input, userId);
		let armed = true;
		const delegate = new Proxy(db.emailDraft, {
			get(target, key) {
				if (key !== "findFirst") return Reflect.get(target, key);
				return async (args: Prisma.EmailDraftFindFirstArgs) => {
					const row = await db.emailDraft.findFirst(args);
					if (armed) {
						armed = false;
						await db.emailDraft.update({
							where: { id: draft.id },
							data: { status: "SENDING" },
						});
					}
					return row;
				};
			},
		});
		const client = new Proxy(db, {
			get: (target, key) =>
				key === "emailDraft" ? delegate : Reflect.get(target, key),
		});
		const racing = new EmailDraftService(client, {} as never, {} as never);
		await expect(
			racing.save(
				{
					...input,
					draftId: draft.id,
					expectedContentVersion: draft.contentVersion,
					body: "late overwrite",
				},
				userId,
			),
		).rejects.toThrow();
		const stored = await db.emailDraft.findUniqueOrThrow({
			where: { id: draft.id },
		});
		expect(stored.status).toBe("SENDING");
		expect(stored.body).toBe("original");
	});

	for (const status of ["SENDING", "SENT"] as const) {
		it(`does not delete a ${status} draft`, async () => {
			const draft = await service.save(input, userId);
			await db.emailDraft.update({ where: { id: draft.id }, data: { status } });
			await expect(service.remove(draft.id, userId)).rejects.toThrow();
			expect(
				(await db.emailDraft.findUniqueOrThrow({ where: { id: draft.id } }))
					.status,
			).toBe(status);
		});
	}

	it("allows only one of two different edits based on the same content version", async () => {
		const draft = await service.save(input, userId);
		const results = await Promise.allSettled(
			["window A", "window B"].map((body) =>
				service.save(
					{
						...input,
						draftId: draft.id,
						expectedContentVersion: draft.contentVersion,
						body,
					},
					userId,
				),
			),
		);
		expect(
			results.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			results.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		const winner = results.find((result) => result.status === "fulfilled");
		if (winner?.status !== "fulfilled") throw new Error("No winning edit");
		const stored = await service.get(draft.id, userId);
		expect(stored.body).toBe(winner.value.body);
		expect(stored.contentVersion).toBe(winner.value.contentVersion);
		expect(stored.contentVersion).not.toBe(draft.contentVersion);
		const next = await service.save(
			{
				...input,
				draftId: draft.id,
				expectedContentVersion: stored.contentVersion,
				body: "reopened",
			},
			userId,
		);
		expect(next.body).toBe("reopened");
	});

	it("rejects a missing version and does not reset draft metadata on conflict", async () => {
		const draft = await service.save(input, userId);
		const original = await db.emailDraft.update({
			where: { id: draft.id },
			data: { status: "FAILED", lastError: "keep this error" },
		});
		await expect(
			service.save({ ...input, draftId: draft.id, body: "overwrite" }, userId),
		).rejects.toThrow("changed");
		const stored = await db.emailDraft.findUniqueOrThrow({
			where: { id: draft.id },
		});
		expect(stored.body).toBe(input.body);
		expect(stored.status).toBe("FAILED");
		expect(stored.lastError).toBe("keep this error");
		expect(stored.updatedAt).toEqual(original.updatedAt);
	});

	it("does not invalidate form content versions when attachments alone change", async () => {
		const draft = await service.save(input, userId);
		await service.addAttachment(
			{ draftId: draft.id, filename: "fixture.txt", contentBase64: "YQ==" },
			userId,
		);
		const saved = await service.save(
			{
				...input,
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				body: "edited",
			},
			userId,
		);
		expect(saved.attachments).toHaveLength(1);
		expect(saved.body).toBe("edited");
	});

	it("refuses sending or deleting with an outdated content version", async () => {
		const draft = await service.save(input, userId);
		const latest = await service.save(
			{
				...input,
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				body: "other window",
				to: [{ email: "recipient@example.test" }],
			},
			userId,
		);
		await expect(
			service.send(draft.id, userId, draft.contentVersion),
		).rejects.toThrow("not sent");
		await expect(
			service.remove(draft.id, userId, draft.contentVersion),
		).rejects.toThrow("not deleted");
		const stored = await service.get(draft.id, userId);
		expect(stored.status).toBe("DRAFT");
		expect(stored.body).toBe("other window");
		expect(stored.contentVersion).toBe(latest.contentVersion);
		expect(
			await service.remove(draft.id, userId, latest.contentVersion),
		).toEqual({ deleted: true });
	});

	it("includes recipient fields in the version token", async () => {
		const draft = await service.save(input, userId);
		const changed = await service.save(
			{
				...input,
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				cc: [{ email: "copy@example.test" }],
			},
			userId,
		);
		expect(changed.contentVersion).not.toBe(draft.contentVersion);
		await expect(
			service.save(
				{
					...input,
					draftId: draft.id,
					expectedContentVersion: draft.contentVersion,
				},
				userId,
			),
		).rejects.toThrow("changed");
	});

	it("rejects send and deletion when another window changes the attachment list", async () => {
		const draft = await service.save(input, userId);
		const attachment = await service.addAttachment(
			{
				draftId: draft.id,
				filename: "other-window.txt",
				contentBase64: "YQ==",
			},
			userId,
		);
		await expect(
			service.send(draft.id, userId, draft.contentVersion, []),
		).rejects.toThrow("attachments changed");
		await expect(
			service.remove(draft.id, userId, draft.contentVersion, []),
		).rejects.toThrow("attachments changed");
		const stored = await service.get(draft.id, userId);
		expect(stored.status).toBe("DRAFT");
		expect(stored.attachments.map((item) => item.id)).toEqual([attachment.id]);
		expect(
			await service.remove(draft.id, userId, stored.contentVersion, [
				attachment.id,
			]),
		).toEqual({ deleted: true });
	});

	it("still removes an editable draft", async () => {
		const draft = await service.save(input, userId);
		expect(await service.remove(draft.id, userId)).toEqual({ deleted: true });
	});
});
