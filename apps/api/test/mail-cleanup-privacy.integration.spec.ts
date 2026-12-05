import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { ownMailMessages, readableMailMessages } from "@crm/db/mail-access";
import { GoogleConnectionService } from "../src/google/google-connection.service";
import { ZohoConnectionService } from "../src/google/zoho-connection.service";

const prefix = `cleanup-privacy-${Date.now()}`;
const owner = `${prefix}-owner`;
const other = `${prefix}-other`;
const viewer = `${prefix}-viewer`;
const service = new GoogleConnectionService(
	db,
	{} as never,
	{} as never,
	{} as never,
	{ recomputeAll: async () => undefined } as never,
);

beforeAll(async () => {
	for (const id of [owner, other, viewer]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await ensureWorkspaceMembership(id);
	}
	await db.mailboxShare.create({
		data: { ownerId: owner, recipientId: viewer },
	});
});

afterAll(async () => {
	await db.emailThread.deleteMany({
		where: { rootMessageId: { startsWith: prefix } },
	});
	await db.user.deleteMany({ where: { id: { in: [owner, other, viewer] } } });
});

async function message(
	name: string,
	sources: { userId: string; source: string }[],
	provider: "gmail" | "zoho" | "unknown" = "gmail",
	legacyOwner = owner,
) {
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${prefix}-${name}`,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
			messageCount: 1,
		},
	});
	return db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: `${prefix}-${name}@example.test`,
			syncedByUserId: legacyOwner,
			gmailMessageId: provider === "gmail" ? name : null,
			zohoMessageId: provider === "zoho" ? name : null,
			direction: "INBOUND",
			fromEmail: "fixture@example.test",
			recipients: [],
			sentAt: new Date(),
			syncs: { create: sources },
		},
	});
}

async function visible(id: string, userId: string) {
	return db.emailMessage.count({
		where: { id, ...readableMailMessages(userId) },
	});
}

describe("Gmail cleanup permission retention", () => {
	it("disconnects Zoho without erasing retained mail or making it public", async () => {
		await db.zohoMailbox.create({
			data: {
				userId: owner,
				email: `${owner}@example.test`,
				encryptedPassword: "fixture-not-a-credential",
			},
		});
		const row = await message(
			"disconnected-zoho",
			[{ userId: owner, source: "zoho" }],
			"zoho",
		);
		const zoho = new ZohoConnectionService(db, {} as never, {} as never);
		expect(await zoho.disconnect(owner)).toEqual({ disconnected: true });
		expect(await visible(row.id, owner)).toBe(1);
		expect(await visible(row.id, viewer)).toBe(1);
		expect(await visible(row.id, other)).toBe(0);
	});

	it("removes the purger's legacy fallback without removing another user's copy", async () => {
		const row = await message("two-owners", [
			{ userId: owner, source: "gmail" },
			{ userId: other, source: "gmail" },
		]);
		expect(await visible(row.id, viewer)).toBe(1);
		await service.purgeSyncedData(owner);
		expect(await visible(row.id, owner)).toBe(0);
		expect(await visible(row.id, viewer)).toBe(0);
		expect(await visible(row.id, other)).toBe(1);
	});

	it("cleans migrated Gmail-only legacy ownership", async () => {
		const row = await message("migrated", [
			{ userId: owner, source: "legacy-ownership" },
		]);
		await service.purgeSyncedData(owner);
		expect(
			await db.emailMessage.findUnique({ where: { id: row.id } }),
		).toBeNull();
	});

	it("preserves Zoho, SMTP and unknown-provenance records", async () => {
		const zoho = await message(
			"zoho",
			[{ userId: owner, source: "zoho" }],
			"zoho",
		);
		const smtp = await message(
			"smtp",
			[{ userId: owner, source: "crm-smtp" }],
			"unknown",
		);
		const unknown = await message("unknown", [], "unknown");
		await service.purgeSyncedData(owner);
		for (const row of [zoho, smtp, unknown])
			expect(
				await db.emailMessage.count({
					where: { id: row.id, ...ownMailMessages(owner) },
				}),
			).toBe(1);
	});

	it("keeps same-user non-Gmail ownership when a message has two provider copies", async () => {
		const row = await message("two-providers", [
			{ userId: owner, source: "gmail" },
			{ userId: owner, source: "zoho" },
			{ userId: owner, source: "legacy-ownership" },
		]);
		await service.purgeSyncedData(owner);
		expect(await visible(row.id, owner)).toBe(1);
		expect(await visible(row.id, viewer)).toBe(1);
	});

	it("does not delete another user's legacy copy when the last explicit sync is removed", async () => {
		const row = await message(
			"other-legacy",
			[{ userId: owner, source: "gmail" }],
			"gmail",
			other,
		);
		await service.purgeSyncedData(owner);
		expect(await visible(row.id, other)).toBe(1);
		expect(await visible(row.id, owner)).toBe(0);
	});
});
