import { afterAll, beforeAll, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { MailAssistService } from "../src/agent/mail-assist.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { contentVersion } from "../src/google/email-draft.service";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
import {
	countMailFolders,
	listMailThreads,
	mailListScope,
} from "../src/mail/mail-list";
import { setPersonalMailState } from "../src/mail/mail-personal-state";
import {
	applyUndoableMailState,
	undoMailState,
} from "../src/mail/mail-state-undo";
import { MailWorkService } from "../src/mail-work/mail-work.service";

import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const owner = `mail-upgrade-${Date.now()}`;
const outsider = `${owner}-outsider`;
const email = `${owner}@example.test`;
let threadId = "";
let messageId = "";
let inboxId = "";
let sentId = "";
let draftId = "";
let session: Awaited<ReturnType<MailIngestionService["forMailbox"]>>;
const message = (
	folderId: string,
	providerMessageId: string,
	isRead: boolean,
) => ({
	rfcMessageId: `${owner}@fixture.test`,
	rootMessageId: `${owner}@fixture.test`,
	subject: "Quote fixture",
	from: { email, name: "Fixture" },
	recipients: [{ email, name: null, kind: "to" as const }],
	body: "Please review the attached quote.",
	bodyHtml: null,
	sentAt: new Date("2026-10-06T03:00:00Z"),
	direction: "OUTBOUND" as const,
	providerMessageId,
	folderId,
	isRead,
	starred: false,
	attachments: [
		{
			filename: "quotation.pdf",
			mimeType: "application/pdf",
			size: 3,
			content: Buffer.from("pdf"),
			contentId: null,
		},
	],
});
beforeAll(async () => {
	for (const id of [owner, outsider]) {
		await db.user.create({
			data: {
				id,
				name: "Mail fixture",
				email: id === owner ? email : `${id}@example.test`,
				emailVerified: true,
			},
		});
		await ensureWorkspaceMembership(id);
	}
	const mailbox = await db.zohoMailbox.create({
		data: {
			userId: owner,
			email,
			encryptedPassword: "fixture-not-credentials",
		},
	});
	inboxId = (
		await db.zohoMailboxFolder.create({
			data: { mailboxId: mailbox.id, path: "Inbox", kind: "INBOX" },
		})
	).id;
	sentId = (
		await db.zohoMailboxFolder.create({
			data: { mailboxId: mailbox.id, path: "Sent", kind: "SENT" },
		})
	).id;
	session = await new MailIngestionService(db, new ActivityStampService(db), {
		mailReceived: async () => undefined,
		inquiryChanged: async () => undefined,
	} as never).forMailbox({
		userId: owner,
		source: "zoho",
		mailboxAddress: email,
		autoCreate: false,
	});
	const ingested = await session.ingest(message(sentId, "10", true));
	threadId = ingested.threadId;
	messageId = ingested.messageId;
	await db.emailSendAttempt.create({
		data: {
			id: owner,
			userId: owner,
			messageId: `${owner}@fixture.test`,
			snapshot: {},
			outcome: "ACCEPTED",
			workProcessedVersion: 0,
		},
	});
	draftId = (
		await db.emailDraft.create({
			data: {
				userId: owner,
				subject: "Fixture",
				body: "Draft",
				to: [email],
				cc: [],
				bcc: [],
			},
		})
	).id;
});
afterAll(async () => {
	await db.emailThread.deleteMany({
		where: { rootMessageId: `${owner}@fixture.test` },
	});
	await db.emailSendAttempt.deleteMany({ where: { userId: owner } });
	await db.user.deleteMany({ where: { id: { in: [owner, outsider] } } });
	await db.$disconnect();
});
it("retains Sent and unread Inbox copies without duplicating the message", async () => {
	await session.ingest(message(inboxId, "20", false));
	await session.ingest(message(inboxId, "20", false));
	expect(
		await db.emailMessage.count({
			where: { rfcMessageId: `${owner}@fixture.test` },
		}),
	).toBe(1);
	expect(await db.emailMessageFolder.count({ where: { messageId } })).toBe(2);
	for (const folder of ["inbox", "sent"]) {
		const result = await listMailThreads(db, { folder }, owner);
		expect(
			result.threads.find((thread) => thread.id === threadId)?.latest
				.deliveryOutcome,
		).toBe("ACCEPTED");
	}
	const counts = await countMailFolders(db, owner, mailListScope(owner));
	expect(counts.find((folder) => folder.kind === "INBOX")).toMatchObject({
		total: 1,
		unread: 1,
	});
	await setPersonalMailState(db, [threadId], owner, { isRead: true });
	await session.ingest(message(inboxId, "20", false));
	expect(
		(await listMailThreads(db, { folder: "inbox" }, owner)).threads[0]?.unread,
	).toBe(false);
});
it("combines sender, recipient, date and attachment filters with privacy", async () => {
	const filter = {
		folder: "all",
		from: owner,
		to: email,
		after: "2026-10-06",
		before: "2026-10-06",
		hasAttachment: true,
		attachment: "QUOTATION",
	};
	expect(
		(await listMailThreads(db, filter, owner)).threads.map(
			(thread) => thread.id,
		),
	).toEqual([threadId]);
	expect(
		(await listMailThreads(db, { ...filter, before: "2026-10-05" }, owner))
			.threads,
	).toHaveLength(0);
	expect((await listMailThreads(db, filter, outsider)).threads).toHaveLength(0);
});
it("shows due follow-ups but excludes snoozed or inaccessible work", async () => {
	await db.mailWork.create({
		data: {
			threadId,
			ownerId: owner,
			status: "NEEDS_REPLY",
			followUpAt: new Date(Date.now() - 60000),
		},
	});
	const service = new MailWorkService(db);
	expect(await service.summary(owner)).toEqual({
		needsReply: 1,
		due: 1,
		waiting: 0,
	});
	expect(await service.summary(outsider)).toEqual({
		needsReply: 0,
		due: 0,
		waiting: 0,
	});
	for (const focus of ["reply", "due"] as const) {
		expect(
			(
				await service.list({ view: "mine", team: false, focus }, owner)
			).rows.map((row) => row.threadId),
		).toEqual([threadId]);
		expect(
			(await service.list({ view: "mine", team: false, focus }, outsider)).rows,
		).toHaveLength(0);
	}
	await db.mailWork.update({
		where: { threadId },
		data: { status: "WAITING" },
	});
	expect(
		(await service.list({ view: "mine", team: false, focus: "reply" }, owner))
			.rows,
	).toHaveLength(0);
	expect(
		(await service.list({ view: "mine", team: false, focus: "due" }, owner))
			.rows,
	).toHaveLength(1);
	await db.mailWork.update({
		where: { threadId },
		data: { snoozedUntil: new Date(Date.now() + 60000) },
	});
	expect(await service.summary(owner)).toEqual({
		needsReply: 0,
		due: 0,
		waiting: 0,
	});
});
it("undo restores mixed previous flags and timestamps and rejects replay, tampering and another user", async () => {
	const second = await db.emailMessage.create({
		data: {
			threadId,
			rfcMessageId: `${owner}-second@fixture.test`,
			syncedByUserId: owner,
			direction: "INBOUND",
			fromEmail: email,
			recipients: [],
			body: "Second message",
			sentAt: new Date(),
			syncs: { create: { userId: owner, source: "zoho" } },
		},
	});
	const earlier = new Date("2026-09-01T00:00:00Z");
	await db.mailPersonalState.upsert({
		where: { userId_messageId: { messageId, userId: owner } },
		create: {
			messageId,
			userId: owner,
			isRead: false,
			starred: true,
			deletedAt: earlier,
			archivedAt: earlier,
		},
		update: {
			isRead: false,
			starred: true,
			deletedAt: earlier,
			archivedAt: earlier,
		},
	});
	await db.mailPersonalState.create({
		data: { messageId: second.id, userId: owner, isRead: true, starred: false },
	});
	const flags = async () =>
		(
			await db.mailPersonalState.findMany({
				where: { userId: owner },
				orderBy: { messageId: "asc" },
			})
		).map(({ messageId, isRead, starred, deletedAt, archivedAt }) => ({
			messageId,
			isRead,
			starred,
			deletedAt,
			archivedAt,
		}));
	const before = await flags();
	for (const action of [
		"read",
		"unread",
		"trash",
		"restore",
		"archive",
		"unarchive",
	] as const) {
		const result = await applyUndoableMailState(db, owner, [threadId], action);
		expect(result.undoToken).toBeString();
		const token = result.undoToken ?? "";
		await expect(undoMailState(db, outsider, token)).rejects.toThrow(
			"another user",
		);
		await expect(undoMailState(db, owner, `${token}x`)).rejects.toThrow(
			"Invalid mail undo receipt",
		);
		expect(await undoMailState(db, owner, token)).toEqual({ restored: 2 });
		await expect(undoMailState(db, owner, `${token}..`)).rejects.toThrow(
			"Invalid mail undo receipt",
		);
		const receipt = JSON.parse(
			Buffer.from(token.split(".")[0] ?? "", "base64url").toString(),
		);
		const expired = Buffer.from(
			JSON.stringify({ ...receipt, expires: Date.now() - 1 }),
		).toString("base64url");
		const secret = process.env.BETTER_AUTH_SECRET;
		if (!secret) throw new Error("Fixture signing secret required");
		const signed = createHmac("sha256", secret)
			.update(`mail-undo:${expired}`)
			.digest("base64url");
		await expect(
			undoMailState(db, owner, `${expired}.${signed}`),
		).rejects.toThrow("expired");
		expect(await flags()).toEqual(before);
		await expect(undoMailState(db, owner, token)).rejects.toThrow(
			"state changed",
		);
	}
});

it("undo conflict rolls back every message and preserves a subsequent modification", async () => {
	const result = await applyUndoableMailState(db, owner, [threadId], "read");
	const rows = await db.mailPersonalState.findMany({
		where: { userId: owner },
		orderBy: { messageId: "asc" },
	});
	const last = rows.at(-1);
	if (!last) throw new Error("Missing test state");
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: owner, messageId: last.messageId } },
		data: {
			starred: !last.starred,
			updatedAt: new Date(last.updatedAt.getTime() + 10),
		},
	});
	await expect(
		undoMailState(db, owner, result.undoToken ?? ""),
	).rejects.toThrow("state changed");
	expect(
		(await db.mailPersonalState.findMany({ where: { userId: owner } })).every(
			(state) => state.isRead,
		),
	).toBe(true);
	expect(
		(
			await db.mailPersonalState.findUniqueOrThrow({
				where: {
					userId_messageId: { userId: owner, messageId: last.messageId },
				},
			})
		).starred,
	).toBe(!last.starred);
});
it("rejects another user's or stale AI draft without contacting a model", async () => {
	const draft = await db.emailDraft.findUniqueOrThrow({
		where: { id: draftId },
		include: { attachments: true },
	});
	const service = new MailAssistService(db, new AccessService(db));
	const input = {
		draftId,
		expectedContentVersion: contentVersion(draft),
		action: "polish" as const,
		instruction: "",
		language: "en" as const,
	};
	await expect(service.generate(input, outsider)).rejects.toThrow(
		"Draft not found",
	);
	await expect(
		service.generate(
			{ ...input, expectedContentVersion: "0".repeat(64) },
			owner,
		),
	).rejects.toThrow("The draft changed");
	expect(
		(await db.emailDraft.findUniqueOrThrow({ where: { id: draftId } })).body,
	).toBe("Draft");
});
