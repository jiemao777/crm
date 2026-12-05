import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	customerRecycleListInput,
	customerRecyclePrepareInput,
	customerRecycleRestoreManyInput,
} from "../../api/src/companies/customer-recycle.contracts";

const t = initTRPC.create();
let role = "editor";
let failNext = false;
const calls: unknown[] = [];
const receipts = new Map<string, object>();
const entries = Array.from({ length: 27 }, (_, index) => ({
	companyId: `recycle-fixture-${index + 1}`,
	version: 2,
	deletedAt: new Date("2026-10-10T00:00:00Z"),
	deletedById: "fixture",
	company: {
		name: `验收客户${String(index + 1).padStart(2, "0")}`,
		countryCode: "CN",
		leadSource: index === 0 ? "展会" : null,
		customerStarRating: index === 0 ? 3 : null,
		source: null,
		ownerId: null,
	},
}));
function read() {
	if (role === "none")
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "隔离验收：回收箱资格已撤销",
		});
}
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			enabled: true,
			systemRole: "member",
			userId: "fixture",
			grants: [
				...(role !== "none"
					? [
							{
								resource: "settings",
								action: "manage_recycle_bin",
								scope: "all",
							},
							{ resource: "company", action: "read", scope: "all" },
						]
					: []),
				...(role === "editor"
					? [
							{ resource: "company", action: "update", scope: "all" },
							{ resource: "company", action: "delete", scope: "all" },
						]
					: []),
			],
		})),
	}),
	customerRecycle: t.router({
		deletionImpact: t.procedure
			.input(customerRecyclePrepareInput)
			.query(({ input }) => {
				read();
				if (role !== "editor")
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "隔离验收：删除权限已撤销",
					});
				if (!entries.some((entry) => entry.companyId === input.companyId))
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "客户已不在回收箱",
					});
				return {
					companyId: input.companyId,
					expectedVersion: 2,
					executable: false,
					references: [],
					coverage: "DIRECT_SINGLE_COLUMN_FOREIGN_KEYS",
					linkedInventory: {
						counts: {
							contacts: "2",
							orders: "1",
							documents: "3",
							storedDocumentBytes: "1024",
							documentsOwnedElsewhere: "1",
						},
						storageVerified: false,
						coverage:
							"CUSTOMER_CONTACT_DEAL_MAIL_SCHEDULE_ORDER_DOCUMENT_LINKS",
						storage: {
							available: true,
							inspected: 3,
							present: 2,
							missing: 1,
							invalid: 0,
							unreadable: 0,
							hasMore: false,
							integrityVerified: false,
						},
					},
				};
			}),
		list: t.procedure.input(customerRecycleListInput).query(({ input }) => {
			read();
			const matching = entries.filter((entry) =>
				entry.company.name.includes(input.search),
			);
			return {
				items: matching.slice(
					(input.page - 1) * input.pageSize,
					input.page * input.pageSize,
				),
				total: matching.length,
				page: input.page,
				pageSize: input.pageSize,
			};
		}),
		restoreMany: t.procedure
			.input(customerRecycleRestoreManyInput)
			.mutation(({ input }) => {
				read();
				if (role !== "editor")
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "隔离验收：客户编辑权已撤销",
					});
				calls.push(input);
				if (failNext) {
					failNext = false;
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "隔离验收：临时失败，请重试",
					});
				}
				if (
					input.items.some(
						(item) =>
							!receipts.has(item.requestId) &&
							!entries.some(
								(entry) =>
									entry.companyId === item.companyId &&
									entry.version === item.expectedVersion,
							),
					)
				)
					throw new TRPCError({
						code: "CONFLICT",
						message: "隔离验收：版本已变化",
					});
				return {
					receipts: input.items.map((item) => {
						const previous = receipts.get(item.requestId);
						if (previous) return previous;
						const receipt = {
							...item,
							resultVersion: item.expectedVersion + 1,
						};
						entries.splice(
							entries.findIndex((entry) => entry.companyId === item.companyId),
							1,
						);
						receipts.set(item.requestId, receipt);
						return receipt;
					}),
				};
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./customer-recycle.browser.tsx", import.meta.url).pathname.replace(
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
if (!bundle) throw new Error("Missing recycle browser bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/flags.css")
			return new Response(
				build.outputs.find((output) => output.path.endsWith(".css")),
				{ headers: { "content-type": "text/css" } },
			);
		if (url.pathname.endsWith(".svg")) {
			const asset = build.outputs.find(
				(output) =>
					output.path.replaceAll("\\", "/").split("/").at(-1) ===
					url.pathname.slice(1),
			);
			return asset
				? new Response(asset, { headers: { "content-type": "image/svg+xml" } })
				: new Response("Not found", { status: 404 });
		}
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
				calls,
				remaining: entries.length,
				database: "none",
			});
		if (url.pathname === "/fixture/role" && request.method === "POST") {
			const body = (await request.json()) as { role: string };
			if (!["editor", "reader", "none"].includes(body.role))
				return new Response("Invalid role", { status: 400 });
			role = body.role;
			return Response.json({ role });
		}
		if (url.pathname === "/fixture/failure" && request.method === "POST") {
			failNext = true;
			return Response.json({ failNext });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		return new Response(
			'<!doctype html><html lang="zh"><meta charset="utf-8"><title>隔离客户回收箱验收</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/flags.css"><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html" } },
		);
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false })}\n`,
);
