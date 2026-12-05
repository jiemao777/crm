import { ensureWorkspaceMembership } from "@crm/auth";
import { db, type Prisma } from "@crm/db";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { EmailDraftService } from "../../api/src/google/email-draft.service";
import {
	recoverSendInput,
	sendAttemptInput,
	sendHistoryInput,
} from "../../api/src/google/google.contracts";
import { MailSubmissionError } from "../../api/src/zoho/mail-submission";

const database = new URL(process.env.DATABASE_URL ?? "");
const currentIsolated =
	process.env.MAIL_RECOVERY_BROWSER_TEST === "isolated" &&
	database.port === "55441" &&
	database.pathname === "/crm_access_control_20261006";
if (
	database.hostname !== "127.0.0.1" ||
	(!currentIsolated &&
		(database.port !== "55432" ||
			database.pathname !== "/crm_mail_privacy_20261004_01"))
)
	throw new Error("Dedicated fixture database required");
const userId = `recovery-browser-${Date.now()}`;
const token = crypto.randomUUID();
let smtpCalls = 0;
let recorded = 0;
let partial = false;
const service = new EmailDraftService(
	db,
	{
		send: async () => {
			smtpCalls++;
			throw partial
				? new MailSubmissionError("partial", {
						accepted: ["yes@example.test"],
						rejected: ["no@example.test"],
					})
				: new MailSubmissionError("uncertain");
		},
	} as never,
	{
		recordOutbound: async () => {
			recorded++;
			return { threadId: "fixture-recorded" };
		},
	} as never,
);
await db.user.create({
	data: {
		id: userId,
		name: "Recovery fixture",
		email: `${userId}@example.test`,
	},
});
await ensureWorkspaceMembership(userId);
if (currentIsolated)
	await db.member.updateMany({ where: { userId }, data: { role: "owner" } });
await db.zohoMailbox.create({
	data: {
		userId,
		email: "sender@example.test",
		host: "imap.zoho.com",
		encryptedPassword: "synthetic",
	},
});
const drafts: string[] = [];
for (const subject of [
	"Unknown fixture",
	"Partial fixture",
	"Confirm fixture",
]) {
	partial = subject === "Partial fixture";
	const draft = await service.save(
		{
			subject,
			body: `${subject} frozen body`,
			to: partial
				? [{ email: "yes@example.test" }, { email: "no@example.test" }]
				: [{ email: "buyer@example.test" }],
			cc: [],
			bcc: [],
		},
		userId,
	);
	drafts.push(draft.id);
	await service.addAttachment(
		{ draftId: draft.id, filename: "fixture.txt", contentBase64: "YQ==" },
		userId,
	);
	try {
		await service.send(draft.id, userId);
	} catch (error) {
		if (!(error instanceof Error) || !error.message.includes("locked"))
			throw error;
	}
}
const originalAttempt = await db.emailSendAttempt.findFirstOrThrow({
	where: { userId },
});
const automaticAttemptId = crypto.randomUUID();
await db.emailSendAttempt.create({
	data: {
		id: automaticAttemptId,
		userId,
		messageId: `<${automaticAttemptId}@fixture.test>`,
		fromEmail: originalAttempt.fromEmail,
		senderAccountId: originalAttempt.senderAccountId,
		mailboxId: originalAttempt.mailboxId,
		mailboxHost: originalAttempt.mailboxHost,
		outcome: "UNKNOWN",
		snapshot: {
			...(originalAttempt.snapshot as Prisma.JsonObject),
			subject: "Automatic reply unknown fixture",
			body: "Automatic reply frozen body",
			automaticReply: true,
		},
	},
});
const t = initTRPC.create();
const procedure = t.procedure.use(async ({ next }) => {
	const result = await next();
	if (!result.ok) {
		const cause = result.error.cause as
			| { getStatus?: () => number }
			| undefined;
		const status = cause?.getStatus?.();
		if (status === 409 || status === 404 || status === 400)
			throw new TRPCError({
				code:
					status === 409
						? "CONFLICT"
						: status === 404
							? "NOT_FOUND"
							: "BAD_REQUEST",
				message: result.error.message,
			});
	}
	return result;
});
const router = t.router({
	google: t.router({
		sendAttempts: procedure.query(() => service.sendAttempts(userId)),
		sendHistory: procedure
			.input(sendHistoryInput)
			.query(({ input }) => service.sendHistory(userId, input.cursor)),
		sendAttempt: procedure
			.input(sendAttemptInput)
			.query(({ input }) => service.sendAttempt(input.attemptId, userId)),
		recoverSend: procedure
			.input(recoverSendInput)
			.mutation(({ input }) => service.recoverSend(input, userId)),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-recovery.browser.tsx", import.meta.url).pathname.replace(
			/^\/([A-Z]:)/,
			"$1",
		),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Missing bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/")
			return new Response(
				`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Isolated recovery check</title><body><div id="root" data-token="${token}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html; charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (request.headers.get("x-fixture-token") !== token)
			return new Response("Forbidden", { status: 403 });
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (
			currentIsolated &&
			url.pathname === "/revoke" &&
			request.method === "POST"
		) {
			await db.member.updateMany({
				where: { userId },
				data: { role: "member" },
			});
			return Response.json({ revoked: true });
		}
		if (url.pathname === "/probe")
			return Response.json({
				smtpCalls,
				recorded,
				drafts: await db.emailDraft.findMany({
					where: { userId },
					select: { id: true, subject: true, status: true, to: true },
				}),
				attempts: await db.emailSendAttempt.findMany({
					where: { userId },
					select: {
						id: true,
						outcome: true,
						resolution: true,
						archivedAt: true,
						snapshot: true,
					},
				}),
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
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
console.log(JSON.stringify({ url: server.url.toString(), fixture: userId }));
