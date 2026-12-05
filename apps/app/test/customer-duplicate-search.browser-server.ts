import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { z } from "zod";
import { customerDuplicateSearchInput } from "../../api/src/companies/customer-duplicate-search.contracts";
import {
	customerDuplicateSearchColumns,
	customerDuplicateSearchPreferenceInput,
} from "../../api/src/companies/customer-duplicate-search-preferences.contracts";
import { projectDuplicateSearchContacts } from "../../api/src/companies/customer-duplicate-search-projection";

let readable = true;
let duplicateAllowed = true;
let fail = false;
let failSave = false;
let preferenceSaves = 0;
let preferenceAttempts = 0;
let releaseSave: (() => void) | undefined;
let saveGate: Promise<void> | undefined;
let preferences: z.infer<typeof customerDuplicateSearchPreferenceInput> = {
	columnOrder: [...customerDuplicateSearchColumns],
	visibleColumns: [...customerDuplicateSearchColumns],
	version: null,
};
const authorizePreferences = () => {
	if (!readable || !duplicateAllowed)
		throw new TRPCError({ code: "FORBIDDEN", message: "没有查重偏好访问权限" });
};
const calls: unknown[] = [];
const t = initTRPC.create();
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			systemRole: "member",
			enabled: true,
			grants: [
				...(readable
					? [{ resource: "company", action: "read", scope: "own" }]
					: []),
				...(duplicateAllowed
					? [{ resource: "company", action: "duplicate_search", scope: "all" }]
					: []),
				{ resource: "customer_pool", action: "read", scope: "all" },
				{ resource: "contact", action: "read", scope: "all" },
			],
		})),
	}),
	companies: t.router({
		duplicateSearchPreferences: t.procedure.query(() => {
			authorizePreferences();
			return preferences;
		}),
		saveDuplicateSearchPreferences: t.procedure
			.input(customerDuplicateSearchPreferenceInput)
			.mutation(async ({ input }) => {
				preferenceAttempts++;
				await saveGate;
				authorizePreferences();
				if (failSave)
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "夹具偏好保存失败",
					});
				if (input.version !== preferences.version)
					throw new TRPCError({
						code: "CONFLICT",
						message: "查重列设置已变化，请重新读取",
					});
				if (JSON.stringify(input) === JSON.stringify(preferences))
					return preferences;
				preferences = { ...input, version: (preferences.version ?? 0) + 1 };
				preferenceSaves++;
				return preferences;
			}),
		duplicateSearch: t.procedure
			.input(customerDuplicateSearchInput)
			.query(({ input }) => {
				calls.push(input);
				if (!duplicateAllowed)
					throw new TRPCError({ code: "FORBIDDEN", message: "没有查重权限" });
				if (!readable)
					throw new TRPCError({ code: "FORBIDDEN", message: "没有读取权限" });
				if (fail)
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "夹具查询暂不可用",
					});
				const total = input.query === "fixture" ? 21 : 0;
				const rows = Array.from({ length: total }, (_, index) => ({
					id: `fixture-${index}`,
					name: `Fixture Company ${String(index).padStart(2, "0")}`,
					shortName: null,
					customerNumber: String(index),
					customerStage: { name: "Fixture stage" },
					country: "Fixture country",
					countryCode: "CN",
					leadSource: "Fixture customer source",
					createdAt: "2001-01-02T03:04:05.000Z",
					customerArchivedAt: index === 1 ? null : "2026-01-02T03:04:05.000Z",
					ownerId: "reader",
					poolState: index === 2 ? "PUBLIC" : "PRIVATE",
					previousOwnerName: index === 2 ? "Fixture Previous Owner" : null,
					owner: { name: "Fixture Owner" },
					contacts:
						index === 1
							? []
							: [
									{
										id: "contact-fixture",
										firstName: index === 2 ? "Pool" : "Fixture",
										lastName: "Contact",
										email: "visible@example.test",
										phone: index === 2 ? null : "012345",
										linkedinUrl:
											index === 2 ? null : "https://linkedin.com/in/fixture",
										twitterUrl: null,
										facebookUrl: null,
										githubUrl: null,
									},
								],
				})).slice(
					input.page * input.pageSize,
					(input.page + 1) * input.pageSize,
				);
				return {
					rows: rows.map((row) => ({
						...row,
						contacts: projectDuplicateSearchContacts(
							row.contacts,
							"contact-fixture",
							input.field,
							input.query,
						),
					})),
					total,
					page: input.page,
					pageSize: input.pageSize,
				};
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-duplicate-search.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
	minify: true,
});
if (!build.success) throw Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((file) => file.path.endsWith(".js"));
if (!bundle) throw Error("Missing bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 11735,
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
				'<!doctype html><html><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Duplicate search fixture</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{ headers: { "content-type": "text/html" } },
			);
		if (url.pathname.startsWith("/control/") && request.method === "POST") {
			const action = url.pathname.split("/").at(-1);
			if (action === "hold-save")
				saveGate = new Promise<void>((resolve) => {
					releaseSave = resolve;
				});
			if (action === "release-save") {
				releaseSave?.();
				saveGate = undefined;
				releaseSave = undefined;
			}
			if (action === "fail") fail = true;
			if (action === "save-fail") failSave = true;
			if (action === "save-recover") failSave = false;
			if (action === "remote-preference")
				preferences = {
					...preferences,
					version: (preferences.version ?? 0) + 1,
				};
			if (action === "recover") fail = false;
			if (action === "revoke") readable = false;
			if (action === "duplicate-revoke") duplicateAllowed = false;
			if (action === "duplicate-restore") duplicateAllowed = true;
			return Response.json({ changed: true });
		}
		if (url.pathname === "/evidence")
			return Response.json({
				calls,
				preferences,
				preferenceSaves,
				preferenceAttempts,
				readable,
				duplicateAllowed,
				fail,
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
