import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { customerPoolClaimInput } from "../../api/src/companies/customer-pool.contracts";

const t = initTRPC.create();
const calls: unknown[] = [];
const router = t.router({
	companies: t.router({
		claimFromPool: t.procedure
			.input(customerPoolClaimInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await new Promise((resolve) => setTimeout(resolve, 3000));
				if (calls.length === 1)
					throw new TRPCError({
						code: "CONFLICT",
						message: "隔离验收：领取失败，请重试",
					});
				return {
					eventId: "fixture-event",
					companyId: input.companyId,
					poolVersion: 3,
					kind: "CLAIM",
				};
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-pool-claim.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing browser bundle");
const styles = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 25);
			return Response.json({ stopped: true });
		}
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(styles, { headers: { "content-type": "text/css" } });
		if (url.pathname === "/probe")
			return Response.json({ calls, database: "none" });
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/ingcho/companies/fixture")
			return new Response(
				"<html lang='zh'><meta charset='utf-8'><title>领取结果</title><body>已跳转客户详情</body></html>",
				{ headers: { "content-type": "text/html" } },
			);
		return new Response(
			'<!doctype html><html lang="zh"><meta charset="utf-8"><title>隔离领取验收</title><link rel="stylesheet" href="/styles.css"><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html" } },
		);
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
