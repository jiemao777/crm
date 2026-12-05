import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { MailAssistService } from "../src/agent/mail-assist.service";
import { MailSummaryService } from "../src/agent/mail-summary.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

describe.skipIf(!isOwnedTestDatabase())("saved per-message summaries", () => {
	const userId = randomUUID();
	const otherId = randomUUID();
	const access = new AccessService(db);
	const assist = new MailAssistService(db, access);
	const service = new MailSummaryService(db, access, assist);
	let threadId: string;
	let messageId: string;
	let secondId: string;
	let cleanup: () => Promise<void>;
	beforeAll(async () => {
		cleanup = await createOwnedCustomerWorkspace();
		for (const id of [userId, otherId]) {
			await db.user.create({
				data: { id, name: "Test reader", email: `${id}@example.test` },
			});
			await db.member.create({
				data: {
					id: randomUUID(),
					organizationId: WORKSPACE_ID,
					userId: id,
					role: "owner",
					createdAt: new Date(),
				},
			});
		}
		const now = new Date();
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: randomUUID(),
				firstMessageAt: now,
				lastMessageAt: now,
				messageCount: 2,
			},
		});
		threadId = thread.id;
		async function message() {
			return db.emailMessage.create({
				data: {
					threadId,
					syncedByUserId: userId,
					rfcMessageId: randomUUID(),
					sentAt: now,
					fromEmail: "buyer@example.test",
					direction: "INBOUND",
					recipients: [],
					body: "Please quote 12 units.",
				},
			});
		}
		messageId = (await message()).id;
		secondId = (await message()).id;
	});
	afterAll(async () => {
		if (threadId) await db.emailThread.deleteMany({ where: { id: threadId } });
		await db.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
		await cleanup?.();
	});

	test("reload, switch, ask, regenerate and recover after provider failure", async () => {
		const generate = spyOn(assist, "read").mockResolvedValue({
			subject: "Quote",
			body: "first summary",
			needsReview: true,
		});
		try {
			const open = { action: "initial", messageId, revision: 0 } as const;
			const results = await Promise.all([
				service.save(open, userId),
				service.save(open, userId),
			]);
			expect(
				results.some((entry) => entry.result?.body === "first summary"),
			).toBe(true);
			expect(generate).toHaveBeenCalledTimes(1);
			generate.mockResolvedValueOnce({
				subject: "Quote",
				body: "12 units",
				needsReview: true,
			});
			const question = await service.save(
				{ action: "ask", question: "How many?", messageId, revision: 1 },
				userId,
			);
			expect(question.followUps[0]?.answer).toBe("12 units");
			const fresh = new MailSummaryService(db, access, assist);
			expect((await fresh.history(secondId, userId)).result).toBeNull();
			expect(await fresh.history(messageId, userId)).toEqual(question);
			expect(await fresh.save(open, userId)).toEqual(question);
			expect(generate).toHaveBeenCalledTimes(2);
			generate.mockRejectedValueOnce(new Error("offline"));
			const regenerate = {
				action: "regenerate",
				messageId,
				revision: 2,
			} as const;
			await expect(fresh.save(regenerate, userId)).rejects.toThrow("offline");
			expect(await fresh.history(messageId, userId)).toEqual(question);
			generate.mockResolvedValueOnce({
				subject: "Quote",
				body: "second summary",
				needsReview: true,
			});
			const regenerated = await fresh.save(regenerate, userId);
			expect(regenerated.result?.body).toBe("second summary");
			expect(regenerated.followUps).toEqual(question.followUps);
			await expect(fresh.save(regenerate, userId)).rejects.toThrow("已更新");
			expect(generate).toHaveBeenCalledTimes(4);
			await expect(fresh.history(messageId, otherId)).rejects.toThrow(
				"无权读取",
			);
			await db.emailMessage.update({
				where: { id: messageId },
				data: { syncedByUserId: otherId },
			});
			expect((await fresh.history(messageId, otherId)).followUps).toEqual([]);
			expect((await fresh.history(messageId, otherId)).result).toBeNull();
			await expect(fresh.history(messageId, userId)).rejects.toThrow(
				"无权读取",
			);
		} finally {
			generate.mockRestore();
		}
	});
});
