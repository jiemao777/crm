import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { ActivityStampService } from "../../api/src/crm/activity-stamp.service";
import { ConversationService } from "../../api/src/google/conversation.service";
import { MailSharingService } from "../../api/src/mail/mail-sharing.service";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55432" ||
	database.pathname !== "/crm_mail_privacy_20261004_01"
)
	throw new Error(
		"Browser fixtures require the dedicated local privacy database",
	);
const prefix = `mail-browser-${Date.now()}`;
const owner = `${prefix}-owner`;
const viewer = `${prefix}-viewer`;
const token = crypto.randomUUID();
const sharing = new MailSharingService(db);
const conversations = new ConversationService(
	db,
	{} as never,
	new ActivityStampService(db),
);
for (const [id, name] of [
	[owner, "测试所有者"],
	[viewer, "测试同事"],
] as const) {
	await db.user.create({ data: { id, name, email: `${id}@example.test` } });
	await ensureWorkspaceMembership(id);
}
const thread = await db.emailThread.create({
	data: {
		rootMessageId: prefix,
		firstMessageAt: new Date(),
		lastMessageAt: new Date(),
		messageCount: 1,
	},
});
const message = await db.emailMessage.create({
	data: {
		threadId: thread.id,
		rfcMessageId: `${prefix}@example.test`,
		syncedByUserId: owner,
		fromEmail: "fixture@example.test",
		direction: "INBOUND",
		recipients: [],
		subject: "隔离测试邮件",
		body: "Fixture content only",
		sentAt: new Date(),
		syncs: { create: { userId: owner, source: "gmail" } },
		attachments: {
			create: {
				filename: "fixture.txt",
				size: 7,
				mimeType: "text/plain",
				content: new Uint8Array(Buffer.from("fixture")),
			},
		},
	},
	include: { attachments: true },
});
const t = initTRPC.context<{ userId: string }>().create();
const recipientInput = (input: unknown) => {
	if (
		!input ||
		typeof input !== "object" ||
		!("recipientId" in input) ||
		typeof input.recipientId !== "string"
	)
		throw new TRPCError({ code: "BAD_REQUEST" });
	return { recipientId: input.recipientId };
};
const router = t.router({
	mailSharing: t.router({
		list: t.procedure.query(({ ctx }) => sharing.list(ctx.userId)),
		grant: t.procedure
			.input(recipientInput)
			.mutation(({ ctx, input }) =>
				sharing.grant(ctx.userId, input.recipientId),
			),
		revoke: t.procedure
			.input(recipientInput)
			.mutation(({ ctx, input }) =>
				sharing.revoke(ctx.userId, input.recipientId),
			),
	}),
	users: t.router({
		list: t.procedure.query(() =>
			db.user.findMany({
				where: { id: { in: [owner, viewer] } },
				select: { id: true, name: true, email: true, image: true },
			}),
		),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-sharing.browser.tsx", import.meta.url).pathname.replace(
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
if (!script) throw new Error("Browser bundle missing");

const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/") {
			const userId =
				url.searchParams.get("actor") === "viewer" ? viewer : owner;
			return new Response(
				`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Isolated mailbox sharing check</title><body><div id="root" data-actor="${userId}" data-token="${token}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html; charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		}
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		const userId = request.headers.get("x-fixture-actor");
		if (
			request.headers.get("x-fixture-token") !== token ||
			(userId !== owner && userId !== viewer)
		)
			return new Response("Forbidden", { status: 403 });
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({ userId }),
				onError: ({ error }) => {
					if (!(error instanceof TRPCError))
						console.error("Fixture RPC failed");
				},
			});
		if (url.pathname === "/probe") {
			const list = await conversations.threads(
				{ folder: "all", scope: "shared" },
				userId,
			);
			let canRead = false;
			let canManage: boolean | null = null;
			let attachment = false;
			try {
				const detail = await conversations.thread(thread.id, userId);
				canRead = true;
				canManage = detail.canManage;
			} catch {}
			try {
				const id = message.attachments[0]?.id;
				if (id)
					attachment =
						(await conversations.attachmentContent(id, userId)).filename ===
						"fixture.txt";
			} catch {}
			return Response.json({
				sharedThreads: list.threads.length,
				canRead,
				canManage,
				attachment,
			});
		}
		if (url.pathname === "/shutdown" && request.method === "POST") {
			await db.emailThread.delete({ where: { id: thread.id } });
			await db.user.deleteMany({ where: { id: { in: [owner, viewer] } } });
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
console.log(JSON.stringify({ url: server.url.toString(), fixture: prefix }));
