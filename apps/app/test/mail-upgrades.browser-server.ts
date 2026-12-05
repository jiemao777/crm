import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { mailAssistInput } from "../../api/src/agent/mail-assist.service";
import { EmailDraftService } from "../../api/src/google/email-draft.service";
import {
	deleteDraftInput,
	draftAttachmentDeleteInput,
	draftAttachmentInput,
	draftInput,
	saveDraftInput,
	sendDraftInput,
} from "../../api/src/google/google.contracts";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55440" ||
	database.pathname !== "/crm_mail_upgrade_20261006"
)
	throw new Error("Dedicated fixture database required");
const userId = `compose-browser-${Date.now()}`;
const token = crypto.randomUUID();
let failSave = false;
let sendingEnabled = true;
let saveCalls = 0;
let deleteCalls = 0;
let smtpCalls = 0;
const service = new EmailDraftService(
	db,
	{
		send: async () => {
			smtpCalls++;
			throw new Error("SMTP disabled in fixture");
		},
	} as never,
	{} as never,
);
await db.user.create({
	data: {
		id: userId,
		name: "Compose fixture",
		email: `${userId}@example.test`,
	},
});
await ensureWorkspaceMembership(userId);
const draft = await service.save(
	{
		to: [{ email: "recipient@example.test" }],
		cc: [],
		bcc: [],
		subject: "Fixture subject",
		body: "Original fixture body",
	},
	userId,
);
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
	mailWork: t.router({
		summary: procedure.query(() => ({ needsReply: 2, due: 1, waiting: 1 })),
	}),
	google: t.router({
		draft: procedure
			.input(draftInput)
			.query(({ input }) => service.get(input.draftId, userId)),
		drafts: procedure.query(() => service.list(userId)),
		zohoStatus: procedure.query(() => ({
			email: "fixture@example.test",
			canSend: sendingEnabled,
			connected: true,
			lastSyncedAt: new Date().toISOString(),
			lastError: null,
		})),
		mailRuntime: procedure.query(() => ({
			sendingEnabled,
			automaticSync: true,
			intervalSeconds: 60,
			aiAvailable: true,
		})),
		assistMail: procedure.input(mailAssistInput).mutation(async () => ({
			subject: "Reviewed fixture",
			body: "Thank you for your inquiry. We will confirm the details.",
			needsReview: true,
		})),
		recipientSuggestions: procedure.query(() => []),
		saveDraft: procedure.input(saveDraftInput).mutation(({ input }) => {
			saveCalls++;
			if (failSave)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Injected save failure",
				});
			return service.save(input, userId);
		}),
		addDraftAttachment: procedure
			.input(draftAttachmentInput)
			.mutation(({ input }) => service.addAttachment(input, userId)),
		removeDraftAttachment: procedure
			.input(draftAttachmentDeleteInput)
			.mutation(({ input }) => service.removeAttachment(input, userId)),
		sendDraft: procedure
			.input(sendDraftInput)
			.mutation(({ input }) =>
				service.send(
					input.draftId,
					userId,
					input.expectedContentVersion,
					input.expectedAttachmentIds,
				),
			),
		deleteDraft: procedure.input(deleteDraftInput).mutation(({ input }) => {
			deleteCalls++;
			return service.remove(
				input.draftId,
				userId,
				input.expectedContentVersion,
				input.expectedAttachmentIds,
			);
		}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-upgrades.browser.tsx", import.meta.url).pathname.replace(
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
if (!script) throw new Error("Missing browser bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/")
			return new Response(
				`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Isolated compose check</title><body><div id="root" data-token="${token}" data-draft="${draft.id}"></div><script type="module" src="/bundle.js"></script></body></html>`,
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
		if (url.pathname === "/probe")
			return Response.json({
				draft: await service.get(draft.id, userId),
				saveCalls,
				deleteCalls,
				smtpCalls,
			});
		if (url.pathname === "/control" && request.method === "POST") {
			const value = (await request.json()) as {
				failSave?: boolean;
				sendingDisabled?: boolean;
			};
			failSave = value.failSave === true;
			sendingEnabled = value.sendingDisabled !== true;
			return Response.json({ failSave });
		}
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
