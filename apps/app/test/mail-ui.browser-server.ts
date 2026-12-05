import fs from "node:fs";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { ActivityStampService } from "../../api/src/crm/activity-stamp.service";
import { ConversationService } from "../../api/src/google/conversation.service";
import { EmailDraftService } from "../../api/src/google/email-draft.service";
import {
	bulkThreadStateInput,
	deleteDraftInput,
	draftInput,
	mailCountsInput,
	markThreadReadInput,
	saveDraftInput,
	sendDraftInput,
	threadInput,
	threadListInput,
	threadStateInput,
} from "../../api/src/google/google.contracts";
import {
	MailComposeService,
	startComposeInput,
} from "../../api/src/google/mail-compose.service";
import {
	countMailFolders,
	listMailThreads,
	mailListScope,
} from "../../api/src/mail/mail-list";
import { setPersonalMailState } from "../../api/src/mail/mail-personal-state";
import {
	applyUndoableMailState,
	undoMailState,
	undoMailStateInput,
} from "../../api/src/mail/mail-state-undo";
import { MailLibraryService } from "../../api/src/mail-library/mail-library.service";
import {
	MailWorkService,
	workChangeInput,
	workIdInput,
	workListInput,
} from "../../api/src/mail-work/mail-work.service";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55440" ||
	database.pathname !== "/crm_mail_upgrade_20261006"
)
	throw new Error("Dedicated fixture database required");
const userId = `mail-ui-${Date.now()}`;
const email = `${userId}@example.test`;
const token = crypto.randomUUID();
let smtpCalls = 0;
let failSave = false;
let lastSyncError: string | null = null;
await db.user.create({ data: { id: userId, name: "UI Fixture", email } });
await ensureWorkspaceMembership(userId);
const mailbox = await db.zohoMailbox.create({
	data: { userId, email, encryptedPassword: "fixture-no-credentials" },
});
const folder = await db.zohoMailboxFolder.create({
	data: { mailboxId: mailbox.id, path: "Inbox", kind: "INBOX" },
});
const ids: string[] = [];
for (const [index, subject] of [
	"test",
	"Quote fixture",
	"Reminder fixture",
].entries()) {
	const date = new Date(Date.now() - index * 60000);
	if (index === 1) date.setDate(date.getDate() - 1);
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${userId}-${index}@fixture.test`,
			subject,
			firstMessageAt: date,
			lastMessageAt: date,
			messageCount: 1,
			messages: {
				create: {
					rfcMessageId: `${userId}-${index}@fixture.test`,
					syncedByUserId: userId,
					zohoMailboxFolderId: folder.id,
					direction: "INBOUND",
					fromEmail: index ? "buyer@example.test" : email,
					fromName: index ? "Fixture Buyer" : "UI Fixture",
					recipients: [{ email, name: "UI Fixture", kind: "to" }],
					subject,
					body:
						index === 2
							? "Long mail paragraph for reply visibility.\n".repeat(100)
							: index
								? "Please review the quotation."
								: "test",
					bodyHtml: index ? null : "<p>test</p>",
					snippet: index ? "Please review the quotation." : "test",
					attachments:
						index === 0
							? {
									create: {
										filename: "fixture-quotation.pdf",
										mimeType: "application/pdf",
										size: 248000,
									},
								}
							: undefined,
					sentAt: date,
					isRead: index === 1,
					syncs: { create: { userId, source: "zoho", mailboxAddress: email } },
				},
			},
			...(index
				? {
						work: {
							create: {
								ownerId: userId,
								status: index === 1 ? "NEEDS_REPLY" : "WAITING",
								followUpAt: index === 2 ? new Date(Date.now() - 60000) : null,
							},
						},
					}
				: {}),
		},
	});
	ids.push(thread.id);
	if (index === 0) {
		await db.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: `${userId}-history@fixture.test`,
				syncedByUserId: userId,
				zohoMailboxFolderId: folder.id,
				direction: "INBOUND",
				fromEmail: email,
				fromName: "UI Fixture",
				recipients: [{ email, name: "UI Fixture", kind: "to" }],
				subject,
				body: "Earlier message body for collapse verification.",
				snippet: "Earlier message preview",
				sentAt: new Date(date.getTime() - 3600000),
				isRead: true,
				syncs: { create: { userId, source: "zoho", mailboxAddress: email } },
			},
		});
	}
}
const conversations = new ConversationService(
	db,
	{} as never,
	new ActivityStampService(db),
);
const drafts = new EmailDraftService(
	db,
	{
		send: async () => {
			smtpCalls++;
			throw new Error("SMTP blocked in fixture");
		},
	} as never,
	conversations,
);
const library = new MailLibraryService(db);
const composer = new MailComposeService(db, drafts, library);
const work = new MailWorkService(db);
const t = initTRPC.create();
const p = t.procedure.use(async ({ next }) => {
	const result = await next();
	if (!result.ok) {
		const status = (
			result.error.cause as { getStatus?: () => number } | undefined
		)?.getStatus?.();
		throw new TRPCError({
			code:
				status === 409
					? "CONFLICT"
					: status === 403
						? "FORBIDDEN"
						: status === 404
							? "NOT_FOUND"
							: "INTERNAL_SERVER_ERROR",
			message: result.error.message,
		});
	}
	return result;
});
const router = t.router({
	google: t.router({
		status: p.query(() => ({ sources: [] })),
		zohoStatus: p.query(() => ({
			email,
			canSend: true,
			connected: true,
			folders: [{ path: "Inbox", kind: "INBOX" }],
			lastSyncedAt: new Date().toISOString(),
			lastError: lastSyncError,
		})),
		mailRuntime: p.query(() => ({
			sendingEnabled: true,
			automaticSync: true,
			intervalSeconds: 60,
			aiAvailable: false,
		})),
		threads: p
			.input(threadListInput)
			.query(({ input }) => listMailThreads(db, input, userId)),
		thread: p
			.input(threadInput)
			.query(({ input }) => conversations.thread(input.threadId, userId)),
		mailCounts: p
			.input(mailCountsInput)
			.query(({ input }) =>
				countMailFolders(db, userId, mailListScope(userId, input?.scope)),
			),
		markThreadRead: p.input(markThreadReadInput).mutation(({ input }) =>
			setPersonalMailState(db, [input.threadId], userId, {
				isRead: input.read,
			}),
		),
		toggleThreadStar: p.input(threadStateInput).mutation(({ input }) =>
			setPersonalMailState(db, [input.threadId], userId, {
				starred: input.starred,
			}),
		),
		bulkThreadStateUndoable: p
			.input(bulkThreadStateInput)
			.mutation(({ input }) =>
				applyUndoableMailState(db, userId, input.threadIds, input.action),
			),
		undoMailState: p
			.input(undoMailStateInput)
			.mutation(({ input }) => undoMailState(db, userId, input.token)),
		startCompose: p
			.input(startComposeInput)
			.mutation(({ input }) => composer.start(input, userId)),
		drafts: p.query(() => drafts.list(userId)),
		draft: p
			.input(draftInput)
			.query(({ input }) => drafts.get(input.draftId, userId)),
		saveDraft: p.input(saveDraftInput).mutation(({ input }) => {
			if (failSave)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Injected save failure",
				});
			return drafts.save(input, userId);
		}),
		sendDraft: p.input(sendDraftInput).mutation(() => {
			throw new TRPCError({
				code: "FORBIDDEN",
				message: "Sending blocked in fixture",
			});
		}),
		deleteDraft: p
			.input(deleteDraftInput)
			.mutation(({ input }) =>
				drafts.remove(
					input.draftId,
					userId,
					input.expectedContentVersion,
					input.expectedAttachmentIds,
				),
			),
		recipientSuggestions: p.query(() => []),
		refreshMail: p.mutation(() => ({ complete: true })),
	}),
	mailWork: t.router({
		summary: p.query(() => work.summary(userId)),
		list: p.input(workListInput).query(({ input }) => work.list(input, userId)),
		detail: p
			.input(workIdInput)
			.query(({ input }) => work.detail(input.threadId, userId)),
		personalBaseline: p.query(() => work.previewPersonalBaseline(userId)),
		assignees: p
			.input(workIdInput)
			.query(({ input }) => work.assignees(input.threadId, userId)),
		change: p
			.input(workChangeInput)
			.mutation(({ input }) => work.change(input, userId)),
	}),
});
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		if (request.headers.get("x-fixture-token") !== token)
			return new Response("Forbidden", { status: 403 });
		const url = new URL(request.url);
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/probe")
			return Response.json({
				smtpCalls,
				drafts: await drafts.list(userId),
				states: await db.mailPersonalState.findMany({ where: { userId } }),
			});
		if (url.pathname === "/control" && request.method === "POST") {
			const value = await request.json();
			failSave = value.failSave === true;
			lastSyncError = value.syncError ?? null;
			return Response.json({ updated: true });
		}
		if (url.pathname === "/shutdown" && request.method === "POST") {
			await db.emailThread.deleteMany({ where: { id: { in: ids } } });
			await db.user.delete({ where: { id: userId } });
			await db.$disconnect();
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 200);
			return Response.json({ cleaned: true });
		}
		return new Response("Not found", { status: 404 });
	},
});
fs.writeFileSync(
	"F:/AIcrm/.scratch/mail-ui-fixture.json",
	JSON.stringify({ url: server.url.toString(), token, userId, ids }),
);
console.log(JSON.stringify({ url: server.url.toString(), fixture: userId }));
