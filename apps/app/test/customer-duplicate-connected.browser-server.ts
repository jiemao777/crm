import {
	customerDuplicatePolicy,
	defaultCustomerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

let policy = defaultCustomerDuplicatePolicy("CUSTOMER");
const matrixFixture = Bun.argv.includes("--matrix");
const lead = defaultCustomerDuplicatePolicy("LEAD");
let readState = "ready";
let manage = true;
let saved = 0;
let attempts = 0;
const t = initTRPC.create();
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			systemRole: "member",
			enabled: true,
			grants: [
				{ resource: "settings", action: "read", scope: "all" },
				...(manage
					? [{ resource: "settings", action: "manage", scope: "all" }]
					: []),
			],
		})),
	}),
	customerDuplicate: t.router({
		settings: t.procedure.query(async () => {
			if (!matrixFixture) return [policy];
			if (readState === "loading") await Bun.sleep(800);
			if (readState === "error")
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "验收读取失败",
				});
			return readState === "empty" ? [lead] : [lead, policy];
		}),
		save: t.procedure.input(customerDuplicatePolicy).mutation(({ input }) => {
			attempts++;
			if (!manage)
				throw new TRPCError({ code: "FORBIDDEN", message: "没有管理权限" });
			if (input.version !== policy.version)
				throw new TRPCError({
					code: "CONFLICT",
					message: "判重设置已变化，请重新加载",
				});
			policy = customerDuplicatePolicy.parse({
				...input,
				version: input.version + 1,
			});
			saved++;
			return policy;
		}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-duplicate-connected.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((file) => file.path.endsWith(".js"));
if (!bundle) throw Error("Missing bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: matrixFixture ? 0 : 4581,
	fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(
				Bun.file(
					new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
				),
				{ headers: { "content-type": "text/css" } },
			);
		if (url.pathname === "/")
			return new Response(
				'<!doctype html><html><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Connected duplicate settings fixture</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{ headers: { "content-type": "text/html" } },
			);
		if (url.pathname === "/control/conflict" && request.method === "POST") {
			policy = { ...policy, version: policy.version + 1 };
			return Response.json({ changed: true });
		}
		if (url.pathname === "/control/revoke" && request.method === "POST") {
			manage = false;
			return Response.json({ changed: true });
		}
		if (
			matrixFixture &&
			request.method === "POST" &&
			url.pathname.startsWith("/control/read/")
		) {
			readState = url.pathname.slice("/control/read/".length);
			return Response.json({ readState });
		}
		if (url.pathname === "/evidence")
			return Response.json({
				policy,
				saved,
				attempts,
				manage,
				database: "none",
			});
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
