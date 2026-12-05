import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";

const t = initTRPC.create();
let role = "manager";
let rows = ["ORDERS", "MAIL", "CALENDAR"].map((kind) => ({
	id: `share-${kind}`,
	companyId: "fixture-company",
	recipientId: "fixture-recipient",
	kind,
	version: 1,
	recipient: { name: "隔离测试成员", disabledAt: null },
	updatedAt: new Date().toISOString(),
}));
const calls: unknown[] = [];
function manage() {
	if (role !== "manager")
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "隔离验收：共享管理权限已撤销",
		});
}
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			enabled: true,
			systemRole: "member",
			grants:
				role === "manager"
					? [{ resource: "company", action: "share", scope: "own" }]
					: [],
		})),
		recordPermissions: t.procedure
			.input(z.unknown())
			.query(() => ({ read: role !== "none", share: role === "manager" })),
	}),
	customerSharing: t.router({
		list: t.procedure.input(z.unknown()).query(() => {
			manage();
			return rows;
		}),
		revoke: t.procedure
			.input(
				z.object({ shareId: z.string(), version: z.number() }).passthrough(),
			)
			.mutation(async ({ input }) => {
				manage();
				calls.push(input);
				await Bun.sleep(1800);
				manage();
				const row = rows.find((entry) => entry.id === input.shareId);
				if (!row || row.version !== input.version)
					throw new TRPCError({
						code: "CONFLICT",
						message: "隔离验收：共享授权已变化，请重新加载",
					});
				rows = rows.filter((entry) => entry.id !== input.shareId);
				return { revoked: true };
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./customer-sharing.browser.tsx", import.meta.url).pathname.replace(
			/^\/([A-Z]:)/,
			"$1",
		),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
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
		if (url.pathname === "/probe")
			return Response.json({
				role,
				rows,
				calls,
				database: "none",
				providerSending: false,
			});
		if (url.pathname === "/fixture/role") {
			const value = url.searchParams.get("value");
			if (!["manager", "reader", "none"].includes(value ?? ""))
				return new Response("Invalid role", { status: 400 });
			role = value!;
			return Response.json({ role });
		}
		if (url.pathname === "/fixture/conflict") {
			rows = rows.map((row) => ({ ...row, version: row.version + 1 }));
			return Response.json({ database: "none" });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		return new Response(
			'<!doctype html><html lang="zh"><meta charset="utf-8"><title>隔离客户共享验收</title><link rel="stylesheet" href="/styles.css"><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html" } },
		);
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false })}\n`,
);
