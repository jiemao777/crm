import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConversationService } from "../src/google/conversation.service";
import { MailDelivery } from "../src/mail/mail-delivery";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned empty test database required");

test("failed send history filters before pagination and rejects foreign or nonmatching cursors", async () => {
	const namespace = randomUUID();
	const owner = `${namespace}-owner`;
	const other = `${namespace}-other`;
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned history",
			slug: namespace,
			createdAt: new Date(),
		},
	});
	try {
		for (const id of [owner, other]) {
			await db.user.create({
				data: { id, name: "Owned fixture", email: `${id}@example.test` },
			});
			await db.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: "owner",
					createdAt: new Date(),
				},
			});
		}
		const snapshot = {
			to: [],
			cc: [],
			bcc: [],
			subject: "Owned history",
			body: "Owned fixture",
			threadId: null,
			inReplyTo: null,
			references: null,
		};
		for (let index = 0; index < 43; index++) {
			await db.emailSendAttempt.create({
				data: {
					id: `${namespace}-${index.toString().padStart(2, "0")}`,
					userId: index === 42 ? other : owner,
					messageId: `${namespace}-${index}@example.test`,
					snapshot,
					outcome: index % 2 ? "REJECTED" : "ACCEPTED",
					startedAt: new Date(Date.UTC(2030, 0, 1, 0, 0, index)),
				},
			});
		}
		const delivery = new MailDelivery(
			db,
			Object.create(ConversationService.prototype),
		);
		const page = await delivery.history(owner, undefined, true);
		expect(page.items).toHaveLength(20);
		expect(page.items.every((row) => row.outcome === "REJECTED")).toBe(true);
		expect(page.nextCursor).toBeDefined();
		const rest = await delivery.history(owner, page.nextCursor, true);
		expect(rest.items).toHaveLength(1);
		expect(rest.nextCursor).toBeUndefined();
		expect(
			new Set([...page.items, ...rest.items].map((row) => row.id)).size,
		).toBe(21);
		expect(
			(await delivery.history(owner)).items.some(
				(row) => row.outcome === "ACCEPTED",
			),
		).toBe(true);
		await expect(
			delivery.history(owner, `${namespace}-42`, true),
		).rejects.toThrow("Submission not found");
		await expect(
			delivery.history(owner, `${namespace}-40`, true),
		).rejects.toThrow("Submission not found");
		await db.user.update({
			where: { id: owner },
			data: { disabledAt: new Date() },
		});
		await expect(
			delivery.history(owner, page.nextCursor, true),
		).rejects.toThrow("该账号已停用");
		await expect(delivery.history(owner)).rejects.toThrow("该账号已停用");
		await db.user.update({ where: { id: owner }, data: { disabledAt: null } });
		expect(
			(await delivery.history(owner, page.nextCursor, true)).items,
		).toHaveLength(1);
		await db.member.delete({ where: { id: owner } });
		await expect(
			delivery.history(owner, page.nextCursor, true),
		).rejects.toThrow("not a member");
		await expect(delivery.history(owner)).rejects.toThrow("not a member");
	} finally {
		await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
		await db.organization.delete({ where: { id: WORKSPACE_ID } });
	}
});
