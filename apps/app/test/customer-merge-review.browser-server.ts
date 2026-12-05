import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	companyMergeBatchInput,
	companyMergeBatchPreviewInput,
} from "../../api/src/companies/companies.contracts";
import type { RouterOutputs } from "../lib/trpc/types";

const styleFlag = Bun.argv.indexOf("--stylesheet");
const stylesheet = styleFlag < 0 ? undefined : Bun.argv[styleFlag + 1];
if (stylesheet && !(await Bun.file(stylesheet).exists()))
	throw Error("Stylesheet required");
let writable = true;
const requests: unknown[] = [];
let successes = 0;
const preview = {
	keep: { id: "keep", name: "主客户" },
	companies: [
		{ id: "keep", name: "主客户" },
		{ id: "merge", name: "来源客户" },
	],
	expected: [
		{ companyId: "keep", updatedAt: "2026-10-13T00:00:00.000Z" },
		{ companyId: "merge", updatedAt: "2026-10-13T00:00:00.000Z" },
	],
	fields: [
		{
			field: "industry",
			values: [
				{ companyId: "keep", value: "保留行业" },
				{ companyId: "merge", value: "来源行业" },
			],
			defaultSourceId: "keep",
		},
	],
	following: {
		groupCheck: true,
		followers: [
			{
				userId: "owner",
				name: "原负责人",
				from: "KEEP",
				owner: true,
				status: "RETAINED",
				groupCompatible: true,
			},
			{
				userId: "outside",
				name: "跨组跟进人",
				from: "MERGE",
				owner: false,
				status: "CARRIED",
				groupCompatible: false,
			},
		],
	},
} satisfies RouterOutputs["companies"]["mergeBatchPreview"];
const t = initTRPC.create();
const router = t.router({
	companies: t.router({
		mergeBatchPreview: t.procedure
			.input(companyMergeBatchPreviewInput)
			.query(() => preview),
		mergeBatch: t.procedure
			.input(companyMergeBatchInput)
			.mutation(({ input }) => {
				requests.push(input);
				if (!writable)
					throw new TRPCError({ code: "FORBIDDEN", message: "合并权限已撤销" });
				successes++;
				return { keepName: "主客户", mergedNames: ["来源客户"] };
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-merge-review.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw Error("Fixture bundle missing");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const path = new URL(request.url).pathname;
		if (path === "/")
			return new Response(
				`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${stylesheet ? '<link rel="stylesheet" href="/style.css">' : ""}<title>Isolated customer merge</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{ headers: { "content-type": "text/html" } },
			);
		if (path === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (path === "/style.css" && stylesheet)
			return new Response(Bun.file(stylesheet), {
				headers: { "content-type": "text/css" },
			});
		if (path === "/probe")
			return Response.json({
				writable,
				requests,
				successes,
				database: "none",
				providerSending: false,
			});
		if (path === "/revoke" && request.method === "POST") {
			writable = false;
			return Response.json({ writable });
		}
		if (path === "/restore" && request.method === "POST") {
			writable = true;
			return Response.json({ writable });
		}
		if (path === "/shutdown" && request.method === "POST") {
			setTimeout(() => server.stop(true), 10);
			return Response.json({ cleaned: true });
		}
		if (path.startsWith("/api/trpc/"))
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
	JSON.stringify({
		url: server.url.toString(),
		database: "none",
		providerSending: false,
	}) + "\n",
);
