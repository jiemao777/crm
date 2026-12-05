import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { db } from "@crm/db";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("the reply migration recovers only accepted manual send snapshots without changing existing content", async () => {
	await db.user.create({
		data: {
			id: "reply-migration-owner",
			name: "Reply migration owner",
			email: "reply-migration@example.test",
		},
	});
	const at = new Date("2026-10-08T00:00:00Z");
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: "migration-original@example.test",
			firstMessageAt: at,
			lastMessageAt: at,
		},
	});
	const keys = ["original", "manual", "automatic", "rejected", "unrelated"];
	for (const key of keys) {
		await db.emailMessage.create({
			data: {
				id: `migration-${key}`,
				threadId: thread.id,
				rfcMessageId: `migration-${key}@example.test`,
				syncedByUserId: "reply-migration-owner",
				direction: key === "original" ? "INBOUND" : "OUTBOUND",
				fromEmail: "reply-migration@example.test",
				recipients: [],
				body: `Body ${key}`,
				snippet: `Snippet ${key}`,
				sentAt: at,
			},
		});
		if (key === "manual" || key === "automatic" || key === "rejected")
			await db.emailSendAttempt.create({
				data: {
					id: `migration-attempt-${key}`,
					userId: "reply-migration-owner",
					messageId: `<MIGRATION-${key.toUpperCase()}@EXAMPLE.TEST>`,
					outcome: key === "rejected" ? "REJECTED" : "ACCEPTED",
					snapshot: {
						inReplyTo: "<MIGRATION-ORIGINAL@EXAMPLE.TEST>",
						automaticReply: key === "automatic",
					},
				},
			});
	}
	const before = await db.emailMessage.findMany({
		select: {
			id: true,
			body: true,
			snippet: true,
			sentAt: true,
			direction: true,
		},
		orderBy: { id: "asc" },
	});
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
	const client = new Client({ connectionString: address.toString() });
	await client.connect();
	try {
		await client.query(
			'ALTER TABLE "emailMessage" DROP COLUMN "replyParentId" CASCADE, DROP COLUMN "inReplyToRfcMessageId", DROP COLUMN "systemTagIds"',
		);
		await client.query(
			'ALTER TABLE "emailMessageSync" DROP COLUMN "providerSent"',
		);
		await client.query(
			readFileSync(
				"../../packages/db/prisma/migrations/20261013110000_mail_reply_relationship/migration.sql",
				"utf8",
			),
		);
	} finally {
		await client.end();
	}
	const manual = await db.emailMessage.findUniqueOrThrow({
		where: { id: "migration-manual" },
	});
	expect(manual.inReplyToRfcMessageId).toBe("migration-original@example.test");
	expect(manual.replyParentId).toBe("migration-original");
	for (const key of ["original", "automatic", "rejected", "unrelated"])
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: `migration-${key}` },
				})
			).replyParentId,
		).toBeNull();
	expect(
		await db.emailMessage.findMany({
			select: {
				id: true,
				body: true,
				snippet: true,
				sentAt: true,
				direction: true,
			},
			orderBy: { id: "asc" },
		}),
	).toEqual(before);
});
