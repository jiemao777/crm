import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@crm/db";
import { type MailDocument, plainMailDocument } from "@crm/db/mail-content";
import type { ConversationService } from "../src/google/conversation.service";
import { MailDelivery } from "../src/mail/mail-delivery";
import {
	mailAcceptedEvent,
	mailInboundEvent,
} from "../src/mail-work/mail-work-events";
import { MailWorkReceiptReconciler } from "../src/mail-work/mail-work-receipt-reconciler.service";
import { MailSubmissionError } from "../src/zoho/mail-submission";
import { startMailBrowser } from "./support/mail-browser";
import { mailFixture } from "./support/mail-fixture";
import { startMailNext } from "./support/mail-next-fixture";

const fixture = mailFixture();
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
	"base64",
);
type Draft = {
	id: string;
	contentVersion: string;
	editorDocument: MailDocument;
	body: string;
	subject: string;
	composeMode: string;
	originMessageId: string | null;
	threadId: string | null;
	inReplyTo: string | null;
	references: string | null;
	to: { email: string; name: string | null }[];
	cc: { email: string }[];
	bcc: { email: string }[];
	attachments: { id: string; filename: string; contentId: string | null }[];
};
type Work = { version: number; status: string; snoozedUntil: string | null };
let source: { id: string; threadId: string };
let reply: Draft;
let forward: Draft;
let template: { id: string; version: number };
let work: Work;
let sourceThreadId: string;
beforeAll(async () => {
	await fixture.start(
		process.env.MAIL_E2E_BROWSER ? process.env.MAIL_E2E_NEXT_DIR : undefined,
	);
	const actor = fixture.current.actors[0]!;
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `workspace-source-${randomUUID()}`,
			subject: "Workspace buyer fixture",
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	sourceThreadId = thread.id;
	source = await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: `workspace-source-${randomUUID()}`,
			syncedByUserId: actor,
			syncs: {
				create: {
					userId: actor,
					source: "zoho",
					mailboxAddress: "sender@example.test",
				},
			},
			direction: "INBOUND",
			fromEmail: "buyer@example.test",
			fromName: "Buyer",
			subject: "Workspace buyer fixture",
			replyTo: [{ email: "quotes@buyer.test", name: "Buyer Sales" }],
			recipients: [
				{ email: "sender@example.test", kind: "to" },
				{ email: "cc@buyer.test", kind: "cc" },
				{ email: "bcc@buyer.test", kind: "bcc" },
			],
			body: "Please quote glass",
			bodyHtml: '<p>Please quote glass<img src="cid:source-logo"></p>',
			sentAt: new Date(Date.now() - 60000),
			attachments: {
				create: [
					{
						filename: "original.pdf",
						mimeType: "application/pdf",
						size: 3,
						content: new Uint8Array([1, 2, 3]),
					},
					{
						filename: "source-logo.png",
						mimeType: "image/png",
						contentId: "source-logo",
						size: png.length,
						content: new Uint8Array(png),
					},
				],
			},
		},
		select: { id: true, threadId: true },
	});
}, 30000);
afterAll(async () => {
	if (sourceThreadId)
		await db.emailThread.deleteMany({ where: { id: sourceThreadId } });
	await fixture.stop();
});
async function change(status: "NEEDS_REPLY" | "WAITING" | "DONE", extra = {}) {
	const result = await fixture.rpc<Work>(
		"mailWork.change",
		{
			threadId: source.threadId,
			expectedVersion: work?.version ?? null,
			status,
			...extra,
		},
		true,
	);
	expect(result.status).toBe(200);
	work = result.data;
}
async function inbound(time = new Date(), auto = false) {
	const row = await db.emailMessage.create({
		data: {
			threadId: source.threadId,
			rfcMessageId: `workspace-inbound-${randomUUID()}`,
			syncedByUserId: fixture.current.actors[0]!,
			syncs: {
				create: {
					userId: fixture.current.actors[0]!,
					source: "zoho",
					mailboxAddress: "sender@example.test",
				},
			},
			direction: "INBOUND",
			fromEmail: "buyer@example.test",
			recipients: [],
			body: "Buyer reply fixture",
			sentAt: time,
			autoResponse: auto,
		},
	});
	await mailInboundEvent(db, row.id);
	return row;
}
async function currentWork() {
	const result = await fixture.rpc<{ work: Work }>("mailWork.detail", {
		threadId: source.threadId,
	});
	expect(result.status).toBe(200);
	work = result.data.work;
	return work;
}

describe("first-version writing and processing workflow", () => {
	it("addresses ordinary Ingcho replies to the customer's Reply-To", async () => {
		const where = { id: "workspace" };
		const workspace = await db.organization.findUniqueOrThrow({ where });
		try {
			await db.organization.update({ where, data: { slug: "ingcho" } });
			const result = await fixture.rpc<{ draft: Draft }>(
				"google.startCompose",
				{ mode: "REPLY", messageId: source.id },
				true,
			);
			expect(result.status).toBe(200);
			expect(result.data.draft.to).toEqual([
				{ email: "quotes@buyer.test", name: "Buyer Sales" },
			]);
			expect(result.data.draft.originMessageId).toBe(source.id);
		} finally {
			await db.organization.update({ where, data: { slug: workspace.slug } });
		}
	});
	it("copies the configured signature once into replies and uses Reply-To while excluding own addresses and Bcc", async () => {
		expect(
			(
				await fixture.rpc(
					"mailLibrary.saveSignature",
					{ document: plainMailDocument("Eric Chen\nIngcho Glass") },
					true,
				)
			).status,
		).toBe(200);
		const result = await fixture.rpc<{ draft: Draft }>(
			"google.startCompose",
			{ mode: "REPLY_ALL", messageId: source.id },
			true,
		);
		expect(result.status).toBe(200);
		reply = result.data.draft;
		expect(reply.to.map((address) => address.email)).toEqual([
			"quotes@buyer.test",
		]);
		expect(reply.cc.map((address) => address.email)).toEqual(["cc@buyer.test"]);
		expect(reply.bcc).toEqual([]);
		expect(reply.attachments.map((file) => file.filename)).toEqual([
			"source-logo.png",
		]);
		expect(reply.editorDocument.content.map((node) => node.type)).toEqual([
			"paragraph",
			"signature",
			"blockquote",
		]);
		const reapplied = await fixture.rpc<Draft>(
			"google.applyLibrary",
			{ draftId: reply.id, expectedContentVersion: reply.contentVersion },
			true,
		);
		expect(reapplied.status).toBe(200);
		reply = reapplied.data;
		expect(
			reply.editorDocument.content.filter((node) => node.type === "signature"),
		).toHaveLength(1);
		expect(reply.attachments).toHaveLength(1);
	});
	it("forwards only the selected message files into a new conversation and denies foreign source access", async () => {
		const result = await fixture.rpc<{ draft: Draft }>(
			"google.startCompose",
			{ mode: "FORWARD", messageId: source.id },
			true,
		);
		expect(result.status).toBe(200);
		forward = result.data.draft;
		expect(forward.attachments.map((file) => file.filename).sort()).toEqual([
			"original.pdf",
			"source-logo.png",
		]);
		expect(forward.threadId).toBeNull();
		expect(forward.inReplyTo).toBeNull();
		expect(forward.references).toBeNull();
		expect(forward.originMessageId).toBe(source.id);
		expect(
			(
				await fixture.rpc(
					"google.startCompose",
					{ mode: "FORWARD", messageId: source.id },
					true,
					1,
				)
			).status,
		).toBe(404);
	});
	it("inserts or explicitly replaces template body without removing the signature/quote or changing a frozen draft later", async () => {
		const created = await fixture.rpc<typeof template>(
			"mailLibrary.saveTemplate",
			{
				name: "Workspace template fixture",
				subject: "Quote for {{companyName}}",
				document: plainMailDocument(
					"Hello {{customerName}}, here is your quote.",
				),
			},
			true,
		);
		expect(created.status).toBe(200);
		template = created.data;
		const result = await fixture.rpc<Draft>(
			"google.applyLibrary",
			{
				draftId: reply.id,
				expectedContentVersion: reply.contentVersion,
				templateId: template.id,
				templateVersion: template.version,
				mode: "replace",
				values: { customerName: "Buyer", companyName: "Glass Buyer" },
			},
			true,
		);
		expect(result.status).toBe(200);
		reply = result.data;
		expect(reply.body).toContain("Hello Buyer");
		expect(
			reply.editorDocument.content.some((node) => node.type === "signature"),
		).toBe(true);
		expect(
			reply.editorDocument.content.some((node) => node.type === "blockquote"),
		).toBe(true);
		expect(
			(
				await fixture.rpc(
					"mailLibrary.saveTemplate",
					{
						id: template.id,
						expectedVersion: template.version,
						name: "Changed later",
						document: plainMailDocument("Must not alter existing drafts"),
					},
					true,
				)
			).status,
		).toBe(200);
		const frozen = await fixture.rpc<Draft>("google.draft", {
			draftId: reply.id,
		});
		expect(frozen.data.contentVersion).toBe(reply.contentVersion);
		expect(frozen.data.body).not.toContain("Must not alter");
	});
	it("does not enroll old mail automatically and does not infer permission from read-only sharing", async () => {
		const first = await fixture.rpc<{ work: Work | null }>("mailWork.detail", {
			threadId: source.threadId,
		});
		expect(first.data.work).toBeNull();
		expect(
			(
				await fixture.rpc(
					"mailSharing.grant",
					{ recipientId: fixture.current.actors[1] },
					true,
				)
			).status,
		).toBe(200);
		expect(
			(
				await fixture.rpc(
					"mailWork.change",
					{ threadId: source.threadId, expectedVersion: null, status: "DONE" },
					true,
					1,
				)
			).status,
		).toBe(403);
		await change("NEEDS_REPLY");
	});
	it("moves to waiting only after an accepted reply to the customer, through the production send ledger", async () => {
		const sent = await fixture.rpc(
			"google.sendDraft",
			{
				draftId: reply.id,
				expectedContentVersion: reply.contentVersion,
				expectedAttachmentIds: reply.attachments.map((file) => file.id),
				expectedSender: "sender@example.test",
			},
			true,
		);
		expect(sent.status).toBe(200);
		expect((await currentWork()).status).toBe("WAITING");
	});
	it("reopens on a newer external reply, clears snooze, and ignores duplicate/historical/automatic messages", async () => {
		await change("WAITING", {
			snoozedUntil: new Date(Date.now() + 3600000).toISOString(),
		});
		await Bun.sleep(80);
		const message = await inbound();
		expect((await currentWork()).status).toBe("NEEDS_REPLY");
		expect(work.snoozedUntil).toBeNull();
		const version = work.version;
		await mailInboundEvent(db, message.id);
		await inbound(new Date(Date.now() - 86400000));
		await inbound(new Date(), true);
		expect((await currentWork()).version).toBe(version);
	});
	it("keeps read/star/trash independent for two users and keeps future/late messages unread", async () => {
		expect(
			(
				await fixture.rpc(
					"google.markThreadRead",
					{ threadId: source.threadId, read: true },
					true,
				)
			).status,
		).toBe(200);
		const mine = await fixture.rpc<{ messages: { isRead: boolean }[] }>(
			"google.thread",
			{ threadId: source.threadId },
		);
		const shared = await fixture.rpc<{ messages: { isRead: boolean }[] }>(
			"google.thread",
			{ threadId: source.threadId },
			false,
			1,
		);
		expect(mine.data.messages.every((message) => message.isRead)).toBe(true);
		expect(shared.data.messages.some((message) => !message.isRead)).toBe(true);
		await inbound(new Date(Date.now() - 3600000));
		const late = await fixture.rpc<{ messages: { isRead: boolean }[] }>(
			"google.thread",
			{ threadId: source.threadId },
		);
		expect(late.data.messages.some((message) => !message.isRead)).toBe(true);
		expect(
			(await db.emailMessage.findUnique({ where: { id: source.id } }))?.isRead,
		).toBe(false);
		expect(
			(
				await fixture.rpc(
					"google.toggleThreadStar",
					{ threadId: source.threadId },
					true,
					1,
				)
			).status,
		).toBe(200);
		const peer = await fixture.rpc<{ messages: { starred: boolean }[] }>(
			"google.thread",
			{ threadId: source.threadId },
			false,
			1,
		);
		const unchanged = await fixture.rpc<{ messages: { starred: boolean }[] }>(
			"google.thread",
			{ threadId: source.threadId },
		);
		expect(peer.data.messages.every((message) => message.starred)).toBe(true);
		expect(unchanged.data.messages.every((message) => !message.starred)).toBe(
			true,
		);
	});
	it("rejects concurrent status updates and never treats a forward as a customer reply", async () => {
		await currentWork();
		const token = work.version;
		const outcomes = await Promise.all([
			fixture.rpc(
				"mailWork.change",
				{ threadId: source.threadId, expectedVersion: token, status: "DONE" },
				true,
			),
			fixture.rpc(
				"mailWork.change",
				{
					threadId: source.threadId,
					expectedVersion: token,
					status: "NEEDS_REPLY",
				},
				true,
			),
		]);
		expect(outcomes.map((result) => result.status).sort()).toEqual([200, 409]);
		await currentWork();
		await change("NEEDS_REPLY");
		const saved = await fixture.rpc<Draft>(
			"google.saveDraft",
			{
				draftId: forward.id,
				expectedContentVersion: forward.contentVersion,
				composeMode: "FORWARD",
				originMessageId: source.id,
				to: [{ email: "internal@example.test" }],
				subject: forward.subject,
				editorDocument: forward.editorDocument,
			},
			true,
		);
		expect(saved.status).toBe(200);
		forward = saved.data;
		const sent = await fixture.rpc<{ threadId: string }>(
			"google.sendDraft",
			{
				draftId: forward.id,
				expectedContentVersion: forward.contentVersion,
				expectedAttachmentIds: forward.attachments.map((file) => file.id),
				expectedSender: "sender@example.test",
			},
			true,
		);
		expect(sent.status).toBe(200);
		expect(sent.data.threadId).not.toBe(source.threadId);
		expect((await currentWork()).status).toBe("NEEDS_REPLY");
	});
	it("finds due waiting work server-side even after personal trash and blocks invalid reassignment", async () => {
		await change("WAITING", {
			followUpAt: new Date(Date.now() - 60000).toISOString(),
			snoozedUntil: null,
		});
		expect(
			(
				await fixture.rpc(
					"google.trashThread",
					{ threadId: source.threadId },
					true,
				)
			).status,
		).toBe(200);
		const peerActive = await fixture.rpc<{ threads: { id: string }[] }>(
			"google.threads",
			{ folder: "all", scope: "shared" },
			false,
			1,
		);
		expect(
			peerActive.data.threads.some((thread) => thread.id === source.threadId),
		).toBe(true);
		const due = await fixture.rpc<{
			rows: { threadId: string; due: boolean }[];
		}>("mailWork.list", { view: "mine" });
		expect(
			due.data.rows.find((row) => row.threadId === source.threadId)?.due,
		).toBe(true);
		expect(
			(
				await fixture.rpc(
					"mailWork.change",
					{
						threadId: source.threadId,
						expectedVersion: work.version,
						status: "WAITING",
						ownerId: "non-member",
					},
					true,
				)
			).status,
		).toBe(403);
	});
	it("keeps rejection, partial acceptance and unknown submissions out of automatic waiting", async () => {
		await currentWork();
		await change("NEEDS_REPLY");
		for (const subject of [
			"HTTP rejected fixture",
			"HTTP partial fixture",
			"HTTP unknown fixture",
		]) {
			const started = await fixture.rpc<{ draft: Draft }>(
				"google.startCompose",
				{ mode: "REPLY", messageId: source.id },
				true,
			);
			expect(started.status).toBe(200);
			const saved = await fixture.rpc<Draft>(
				"google.saveDraft",
				{
					draftId: started.data.draft.id,
					expectedContentVersion: started.data.draft.contentVersion,
					threadId: source.threadId,
					composeMode: "REPLY",
					originMessageId: source.id,
					to: [{ email: "buyer@example.test" }, { email: "peer@example.test" }],
					subject,
					editorDocument: plainMailDocument("Synthetic submission outcome"),
				},
				true,
			);
			expect(saved.status).toBe(200);
			const submitted = await fixture.rpc(
				"google.sendDraft",
				{
					draftId: saved.data.id,
					expectedContentVersion: saved.data.contentVersion,
					expectedAttachmentIds: saved.data.attachments.map((file) => file.id),
					expectedSender: "sender@example.test",
				},
				true,
			);
			expect([409, 500]).toContain(submitted.status);
			const attempt = await db.emailSendAttempt.findFirstOrThrow({
				where: { draftId: saved.data.id },
			});
			expect(attempt.outcome).toBe(
				subject.includes("rejected")
					? "REJECTED"
					: subject.includes("partial")
						? "PARTIAL"
						: "UNKNOWN",
			);
			expect((await currentWork()).status).toBe("NEEDS_REPLY");
		}
	});
	it("repairs deferred receipt processing when opening the queue, without resending", async () => {
		await change("NEEDS_REPLY");
		const started = await fixture.rpc<{ draft: Draft }>(
			"google.startCompose",
			{ mode: "REPLY", messageId: source.id },
			true,
		);
		expect(started.status).toBe(200);
		const saved = await fixture.rpc<Draft>(
			"google.saveDraft",
			{
				draftId: started.data.draft.id,
				expectedContentVersion: started.data.draft.contentVersion,
				threadId: source.threadId,
				composeMode: "REPLY",
				originMessageId: source.id,
				to: [{ email: "buyer@example.test" }],
				subject: "Deferred queue fixture",
				editorDocument: plainMailDocument("Synthetic accepted reply"),
			},
			true,
		);
		expect(saved.status).toBe(200);
		expect(
			(
				await fixture.rpc(
					"google.sendDraft",
					{
						draftId: saved.data.id,
						expectedContentVersion: saved.data.contentVersion,
						expectedAttachmentIds: saved.data.attachments.map(
							(file) => file.id,
						),
						expectedSender: "sender@example.test",
					},
					true,
				)
			).status,
		).toBe(200);
		const attempt = await db.emailSendAttempt.findFirstOrThrow({
			where: { draftId: saved.data.id },
		});
		await db.mailWorkEvent.deleteMany({
			where: {
				threadId: source.threadId,
				id: { startsWith: `accepted:${attempt.id}:` },
			},
		});
		await db.mailWork.update({
			where: { threadId: source.threadId },
			data: { status: "NEEDS_REPLY", waitingAttemptId: null },
		});
		await db.emailSendAttempt.update({
			where: { id: attempt.id },
			data: { workProcessedVersion: null },
		});
		expect((await currentWork()).status).toBe("WAITING");
		await db.$transaction([
			db.mailWorkEvent.deleteMany({
				where: { id: `accepted:${attempt.id}:${attempt.version}` },
			}),
			db.mailWork.update({
				where: { threadId: source.threadId },
				data: { status: "NEEDS_REPLY", waitingAttemptId: null },
			}),
			db.emailSendAttempt.update({
				where: { id: attempt.id },
				data: { workProcessedVersion: null },
			}),
		]);
		const reconciler = new MailWorkReceiptReconciler(db);
		reconciler.onApplicationBootstrap();
		await reconciler.onApplicationShutdown();
		expect(
			await db.mailWork.findUnique({ where: { threadId: source.threadId } }),
		).toMatchObject({
			status: "WAITING",
			waitingAttemptId: attempt.id,
		});
		expect(
			await db.emailSendAttempt.findUnique({ where: { id: attempt.id } }),
		).toMatchObject({
			workProcessedVersion: attempt.version,
		});
		const delivery = new MailDelivery(db, {} as ConversationService);
		await delivery.settle(
			attempt.id,
			new MailSubmissionError("partial", {
				accepted: ["buyer@example.test"],
				rejected: ["peer@example.test"],
			}),
		);
		expect((await currentWork()).status).toBe("NEEDS_REPLY");
		await change("DONE");
		const version = work.version;
		await delivery.settle(
			attempt.id,
			new MailSubmissionError("partial", {
				accepted: ["buyer@example.test"],
				rejected: ["peer@example.test"],
			}),
		);
		expect((await currentWork()).status).toBe("DONE");
		expect(work.version).toBe(version);
	});
	it("preserves a newer customer arrival when its event races an accepted reply receipt", async () => {
		await currentWork();
		await change("NEEDS_REPLY");
		const started = await fixture.rpc<{ draft: Draft }>(
			"google.startCompose",
			{ mode: "REPLY", messageId: source.id },
			true,
		);
		expect(started.status).toBe(200);
		const draft = started.data.draft;
		expect(
			(
				await fixture.rpc(
					"google.sendDraft",
					{
						draftId: draft.id,
						expectedContentVersion: draft.contentVersion,
						expectedAttachmentIds: draft.attachments.map((file) => file.id),
						expectedSender: "sender@example.test",
					},
					true,
				)
			).status,
		).toBe(200);
		const attempt = await db.emailSendAttempt.findFirstOrThrow({
			where: { draftId: draft.id },
		});
		expect(attempt.outcome).toBe("ACCEPTED");
		await db.mailWorkEvent.deleteMany({
			where: { id: `accepted:${attempt.id}:${attempt.version}` },
		});
		await db.mailWork.update({
			where: { threadId: source.threadId },
			data: { status: "NEEDS_REPLY", waitingAttemptId: null },
		});
		await Bun.sleep(20);
		const actor = fixture.current.actors[0];
		if (!actor) throw new Error("Missing fixture owner");
		const message = await db.emailMessage.create({
			data: {
				threadId: source.threadId,
				rfcMessageId: `workspace-race-${randomUUID()}`,
				syncedByUserId: actor,
				direction: "INBOUND",
				fromEmail: "buyer@example.test",
				syncs: {
					create: {
						userId: actor,
						source: "zoho",
						mailboxAddress: "sender@example.test",
					},
				},
				subject: "Concurrent buyer request fixture",
				body: "New request after submission began",
				recipients: [],
				sentAt: new Date(),
			},
		});
		await Promise.all([
			mailAcceptedEvent(db, attempt.id),
			mailInboundEvent(db, message.id),
		]);
		expect((await currentWork()).status).toBe("NEEDS_REPLY");
		const version = work.version;
		await Promise.all([
			mailInboundEvent(db, message.id),
			mailAcceptedEvent(db, attempt.id),
		]);
		expect((await currentWork()).version).toBe(version);
		await change("DONE");
		await db.mailWorkEvent.deleteMany({
			where: { id: `accepted:${attempt.id}:${attempt.version}` },
		});
		await mailAcceptedEvent(db, attempt.id);
		expect((await currentWork()).status).toBe("DONE");
		expect(work.version).toBe(version + 1);
	});
	it("restores expired snoozes from persisted dates without changing processing status", async () => {
		await change("NEEDS_REPLY", {
			snoozedUntil: new Date(Date.now() + 3600000).toISOString(),
		});
		const hidden = await fixture.rpc<{ rows: { threadId: string }[] }>(
			"mailWork.list",
			{ view: "mine" },
		);
		expect(
			hidden.data.rows.some((row) => row.threadId === source.threadId),
		).toBe(false);
		const snoozed = await fixture.rpc<{ rows: { threadId: string }[] }>(
			"mailWork.list",
			{ view: "snoozed" },
		);
		expect(
			snoozed.data.rows.some((row) => row.threadId === source.threadId),
		).toBe(true);
		await db.mailWork.update({
			where: { threadId: source.threadId },
			data: { snoozedUntil: new Date(Date.now() - 1000) },
		});
		const restored = await fixture.rpc<{ rows: { threadId: string }[] }>(
			"mailWork.list",
			{ view: "mine" },
		);
		expect(
			restored.data.rows.some((row) => row.threadId === source.threadId),
		).toBe(true);
		expect((await currentWork()).status).toBe("NEEDS_REPLY");
		await change("DONE");
	});
	it("requires explicit omission of unavailable original attachments before creating a forward", async () => {
		const file = await db.emailAttachment.findFirstOrThrow({
			where: { messageId: source.id, filename: "original.pdf" },
		});
		try {
			await db.emailAttachment.update({
				where: { id: file.id },
				data: { content: new Uint8Array([1]) },
			});
			expect(
				(
					await fixture.rpc(
						"google.startCompose",
						{ mode: "FORWARD", messageId: source.id },
						true,
					)
				).status,
			).toBe(400);
			const result = await fixture.rpc<{ draft: Draft }>(
				"google.startCompose",
				{ mode: "FORWARD", messageId: source.id, omitAttachmentIds: [file.id] },
				true,
			);
			expect(result.status).toBe(200);
			expect(result.data.draft.attachments).toHaveLength(1);
			expect(result.data.draft.body).toContain(
				"Attachment explicitly omitted: original.pdf",
			);
		} finally {
			await db.emailAttachment.update({
				where: { id: file.id },
				data: { content: file.content },
			});
		}
	});
	it("rejects unreadable assignment and lets a source owner reclaim an offboarded processing slot without admin bypass", async () => {
		await currentWork();
		expect(
			(
				await fixture.rpc(
					"mailSharing.revoke",
					{ recipientId: fixture.current.actors[1] },
					true,
				)
			).status,
		).toBe(200);
		expect(
			(
				await fixture.rpc(
					"mailWork.change",
					{
						threadId: source.threadId,
						expectedVersion: work.version,
						status: "DONE",
						ownerId: fixture.current.actors[1],
					},
					true,
				)
			).status,
		).toBe(400);
		expect(
			(
				await fixture.rpc(
					"mailSharing.grant",
					{ recipientId: fixture.current.actors[1] },
					true,
				)
			).status,
		).toBe(200);
		await change("DONE", { ownerId: fixture.current.actors[1] });
		const owner = await db.member.findFirstOrThrow({
			where: { userId: fixture.current.actors[0] },
		});
		const peer = await db.member.findFirstOrThrow({
			where: { userId: fixture.current.actors[1] },
		});
		try {
			await db.member.delete({ where: { id: peer.id } });
			await db.member.update({
				where: { id: owner.id },
				data: { role: "member" },
			});
			const detail = await fixture.rpc<{ canReclaim: boolean }>(
				"mailWork.detail",
				{ threadId: source.threadId },
			);
			expect(detail.data.canReclaim).toBe(true);
			await change("DONE");
			expect(
				(
					await db.mailWork.findUniqueOrThrow({
						where: { threadId: source.threadId },
					})
				).ownerId,
			).toBe(fixture.current.actors[0]!);
		} finally {
			await db.member.update({
				where: { id: owner.id },
				data: { role: owner.role },
			});
			await db.member.create({ data: peer });
		}
	});
	it("archives only the reader's existing messages, keeps other inboxes and work intact, and leaves a later arrival visible", async () => {
		for (const session of [0, 1])
			expect(
				(
					await fixture.rpc(
						"google.bulkThreadState",
						{ threadIds: [source.threadId], action: "restore" },
						true,
						session,
					)
				).status,
			).toBe(200);
		expect(
			(
				await fixture.rpc(
					"google.bulkThreadState",
					{ threadIds: [source.threadId], action: "archive" },
					true,
					1,
				)
			).status,
		).toBe(200);
		const shared = await fixture.rpc<{ threads: { id: string }[] }>(
			"google.threads",
			{ folder: "inbox", scope: "shared" },
			false,
			1,
		);
		expect(shared.data.threads.some((row) => row.id === source.threadId)).toBe(
			false,
		);
		const mine = await fixture.rpc<{ threads: { id: string }[] }>(
			"google.threads",
			{ folder: "inbox" },
		);
		expect(mine.data.threads.some((row) => row.id === source.threadId)).toBe(
			true,
		);
		const archived = await fixture.rpc<{ threads: { id: string }[] }>(
			"google.threads",
			{ folder: "crm-archive", scope: "shared" },
			false,
			1,
		);
		expect(
			archived.data.threads.some((row) => row.id === source.threadId),
		).toBe(true);
		expect((await currentWork()).status).toBe("DONE");
		const arrival = await inbound(new Date("2040-01-01T00:00:00Z"));
		expect(
			await db.mailPersonalState.findUnique({
				where: {
					userId_messageId: {
						userId: fixture.current.actors[1]!,
						messageId: arrival.id,
					},
				},
			}),
		).toBeNull();
		const refreshed = await fixture.rpc<{ threads: { id: string }[] }>(
			"google.threads",
			{ folder: "inbox", scope: "shared" },
			false,
			1,
		);
		expect(
			refreshed.data.threads.some((row) => row.id === source.threadId),
		).toBe(true);
		expect(
			(
				await fixture.rpc(
					"google.bulkThreadState",
					{ threadIds: [source.threadId], action: "unarchive" },
					true,
					1,
				)
			).status,
		).toBe(200);
		expect(
			await db.mailPersonalState.count({
				where: {
					userId: fixture.current.actors[1]!,
					archivedAt: { not: null },
				},
			}),
		).toBe(0);
		await db.emailMessage.delete({ where: { id: arrival.id } });
		expect(
			(
				await fixture.rpc(
					"google.bulkThreadState",
					{ threadIds: [source.threadId], action: "trash" },
					true,
				)
			).status,
		).toBe(200);
	});
	it.skipIf(!process.env.MAIL_E2E_BROWSER)(
		"validates the authenticated rich editor, library and persistent work queue in Chrome",
		async () => {
			const nextRoot = process.env.MAIL_E2E_NEXT_DIR;
			if (!nextRoot) throw new Error("Staged Next root required");
			const session = fixture.current.sessions[0]!;
			const next = await startMailNext(
				nextRoot,
				fixture.current.url,
				fixture.secret,
				`${session.cookieName}=${session.cookieValue}`,
			);
			let browser: Awaited<ReturnType<typeof startMailBrowser>> | undefined;
			try {
				browser = await startMailBrowser();
				const { checkMailWritingBrowser } = await import(
					"../../app/test/mail-writing.browser-check.mjs"
				);
				const workspace = await db.organization.findUniqueOrThrow({
					where: { id: "workspace" },
					select: { slug: true },
				});
				const result = await checkMailWritingBrowser(
					{
						...fixture.current,
						apiUrl: fixture.current.url,
						url: next.url,
						slug: workspace.slug,
						sourceThreadId: source.threadId,
					},
					process.env.MAIL_E2E_ARTIFACTS ||
						join(tmpdir(), "aicrm-mail-full-check"),
					browser.request,
				);
				expect(result.passed).toBeGreaterThanOrEqual(10);
			} finally {
				try {
					await browser?.stop();
				} finally {
					await next.stop();
				}
			}
		},
		240000,
	);
});
