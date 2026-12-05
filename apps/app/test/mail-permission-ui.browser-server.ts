import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

const owner = {
	id: "fixture-owner",
	name: "测试所有者",
	email: "owner@example.test",
	image: null,
};
const recipient = {
	id: "fixture-colleague",
	name: "测试同事",
	email: "colleague@example.test",
	image: null,
};
let shared = true;
let revokeCalls = 0;
let grantCalls = 0;
const createdAt = new Date().toISOString();
const list = () => ({
	given: shared ? [{ recipient, createdAt }] : [],
	received: [],
});
const recipientInput = (input: unknown) => {
	if (
		!input ||
		typeof input !== "object" ||
		!("recipientId" in input) ||
		input.recipientId !== recipient.id
	)
		throw new TRPCError({ code: "BAD_REQUEST" });
	return { recipientId: recipient.id };
};
const t = initTRPC.create();
const router = t.router({
	users: t.router({ list: t.procedure.query(() => [owner, recipient]) }),
	mailSharing: t.router({
		list: t.procedure.query(list),
		grant: t.procedure.input(recipientInput).mutation(() => {
			grantCalls += 1;
			shared = true;
			return list();
		}),
		revoke: t.procedure.input(recipientInput).mutation(() => {
			revokeCalls += 1;
			if (!shared) throw new TRPCError({ code: "NOT_FOUND" });
			shared = false;
			return list();
		}),
	}),
});

const build = await Bun.build({
	entrypoints: [
		new URL(
			"./mail-permission-ui.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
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
		if (url.pathname === "/" || url.pathname === "/sharing") {
			const page = url.pathname === "/sharing" ? "sharing" : "reply";
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><title>Isolated mail permission UI check</title><body><div id="root" data-page="${page}" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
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
		if (url.pathname === "/probe")
			return Response.json({ shared, grantCalls, revokeCalls });
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 200);
			return Response.json({ cleaned: true });
		}
		return new Response("Not found", { status: 404 });
	},
});
console.log(
	JSON.stringify({
		url: server.url.toString(),
		database: "none",
		providerSending: false,
	}),
);
