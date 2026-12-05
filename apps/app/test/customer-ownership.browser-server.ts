import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";

const t = initTRPC.create();
const stamp = new Date().toISOString();
let mode = "unknown";
const receipts = new Map<string, unknown>();
const calls: unknown[] = [];
const members = Array.from({ length: 25 }, (_, index) => ({
	id: `member-${index}`,
	name: `测试成员${String(index).padStart(2, "0")}`,
}));
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			userId: "ownership-fixture",
			enabled: true,
			systemRole: "member",
			grants: ["read", "assign", "share"].map((action) => ({
				resource: "company",
				action,
				scope: "all",
			})),
		})),
	}),
	customerOwnership: t.router({
		prepare: t.procedure
			.input(z.object({ companyIds: z.array(z.string()) }))
			.query(({ input }) =>
				input.companyIds.map((id) => ({
					id,
					ownerId: "ownership-fixture",
					updatedAt: stamp,
				})),
			),
		targets: t.procedure
			.input(
				z.object({ q: z.string(), page: z.number(), pageSize: z.number() }),
			)
			.query(({ input }) => {
				const matching = members.filter((member) =>
					member.name.includes(input.q),
				);
				return {
					rows: matching.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: matching.length,
					page: input.page,
					pageSize: input.pageSize,
				};
			}),
		transfer: t.procedure
			.input(z.object({ requestId: z.uuid() }).passthrough())
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1600);
				if (receipts.has(input.requestId)) return receipts.get(input.requestId);
				if (mode === "conflict")
					throw new TRPCError({
						code: "CONFLICT",
						message: "隔离验收：客户归属已变化，请重新加载",
					});
				const result = { requestId: input.requestId, updated: 2 };
				receipts.set(input.requestId, result);
				if (mode === "unknown")
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "隔离验收：结果暂不可确认，请恢复原请求",
					});
				return result;
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-ownership.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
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
				calls,
				receipts: [...receipts],
				mode,
				database: "none",
				providerSending: false,
			});
		if (url.pathname === "/fixture/mode") {
			const value = url.searchParams.get("value");
			if (!["unknown", "success", "conflict"].includes(value ?? ""))
				return new Response("Invalid mode", { status: 400 });
			mode = value ?? "unknown";
			return Response.json({ mode });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		return new Response(
			'<!doctype html><html lang="zh"><meta charset="utf-8"><title>隔离归属验收</title><link rel="stylesheet" href="/styles.css"><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html" } },
		);
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false })}\n`,
);
