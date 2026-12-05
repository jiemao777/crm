import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import {
	contactListInput,
	contactUpdateArgs,
} from "../../api/src/contacts/contacts.contracts";
import type { RouterOutputs } from "../lib/trpc/types";

type Contact = RouterOutputs["contacts"]["byId"];
const token = crypto.randomUUID();
let mode = "full";
const calls: { path: string; input: unknown }[] = [];
const mutations: string[] = [];
let deleted = false;
const records = new Map<string, Contact>();
for (let index = 0; index < 27; index++) {
	const contact: Contact = {
		id: `contact-${index}`,
		nickname: `Isolated ${String(index).padStart(2, "0")}`,
		firstName: `Person ${index}`,
		lastName: null,
		email: `person${index}@example.test`,
		title: index === 0 ? "Before title" : null,
		seniority: null,
		birthday: null,
		phone: null,
		facebookUrl: null,
		gender: null,
		notes: null,
		linkedinUrl: null,
		twitterUrl: null,
		githubUrl: null,
		imageUrl: null,
		enrichmentStatus: "COMPLETE",
		enrichmentError: null,
		company: null,
		owner: {
			id: "fixture-owner",
			name: "Fixture owner",
			email: "owner@example.test",
			image: null,
		},
		queued: false,
		createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
		brief: null,
		facts: [],
		relationship: {
			emails: 0,
			threads: 0,
			lastReplyAt: null,
			meetings: 0,
			nextMeeting: null,
			colleagues: [],
		},
		isPrimaryContact: false,
		deals: [],
	};
	records.set(contact.id, contact);
}
const t = initTRPC.create();
const read = t.procedure.use(({ path, input, next }) => {
	calls.push({ path, input });
	if (mode === "none" && path.startsWith("contacts."))
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Contact access revoked",
		});
	return next();
});
function get(id: string) {
	const row = records.get(id);
	if (!row)
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "Contact no longer exists",
		});
	return row;
}
const router = t.router({
	contacts: t.router({
		list: read.input(contactListInput).query(({ input }) => {
			let rows = [...records.values()].filter((row) =>
				[row.nickname, row.firstName, row.email].some((value) =>
					value?.toLowerCase().includes(input.q.toLowerCase()),
				),
			);
			rows.sort(
				(a, b) =>
					a.createdAt.localeCompare(b.createdAt) *
					(input.dir === "desc" ? -1 : 1),
			);
			const total = rows.length;
			rows = rows.slice(
				(input.page - 1) * input.pageSize,
				input.page * input.pageSize,
			);
			return {
				rows: rows.map((row) => ({ ...row, lastActivityAt: null })),
				total,
				facetCounts: {
					owner: { "fixture-owner": total },
					company: { none: total },
				},
			};
		}),
		byId: read
			.input(z.object({ id: z.string() }))
			.query(({ input }) => get(input.id)),
		update: read.input(contactUpdateArgs).mutation(({ input }) => {
			if (mode !== "full" && mode !== "delete-denied")
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Write access revoked",
				});
			const row = get(input.id);
			Object.assign(row, input.data);
			mutations.push("update");
			return {
				id: row.id,
				firstName: row.firstName,
				lastName: row.lastName,
				nickname: row.nickname,
			};
		}),
		delete: read.input(z.object({ id: z.string() })).mutation(({ input }) => {
			if (mode !== "full")
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Delete rejected by current server permission",
				});
			const row = get(input.id);
			records.delete(input.id);
			deleted = true;
			mutations.push("delete");
			return { id: input.id, name: row.nickname ?? row.firstName };
		}),
	}),
	access: t.router({
		mailboxes: read.query(() => []),
		me: read.query(() => ({
			enabled: true,
			grants:
				mode === "none" || mode === "grants-only"
					? []
					: ["read", ...(mode === "read-only" ? [] : ["update", "delete"])].map(
							(action) => ({ resource: "contact", action, scope: "own" }),
						),
		})),
		recordPermissions: read.input(z.unknown()).query(() => ({
			read: mode !== "none" && mode !== "grants-only",
			update: mode === "full" || mode === "delete-denied",
			delete: mode === "full" || mode === "delete-denied",
			assign: false,
			share: false,
		})),
	}),
	users: t.router({ list: read.query(() => []) }),
	companies: t.router({ options: read.input(z.unknown()).query(() => []) }),
	conversations: t.router({ list: read.input(z.unknown()).query(() => []) }),
	activities: t.router({
		timeline: read
			.input(z.unknown())
			.query(() => ({ entries: [], nextCursor: null })),
		timelineCounts: read.input(z.unknown()).query(() => ({})),
	}),
	google: t.router({
		zohoStatus: read.query(() => ({ canSend: false })),
		mailRuntime: read.query(() => ({
			sendingEnabled: false,
			sendingAvailable: false,
			canSend: false,
		})),
	}),
	mailAccounts: t.router({ list: read.query(() => ({ items: [] })) }),
});
const stub = new URL(
	"./support/contacts-independent-navigation.tsx",
	import.meta.url,
).pathname.replace(/^\/([A-Z]:)/, "$1");
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./contacts-independent.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	minify: true,
	define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
	plugins: [
		{
			name: "isolated-framework-navigation",
			setup(builder) {
				builder.onResolve({ filter: /^next\/(navigation|link)$/ }, () => ({
					path: stub,
				}));
				builder.onResolve({ filter: /(^|\/)agent-panel$/ }, () => ({
					path: stub,
				}));
			},
		},
	],
});
if (!build.success) throw Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw Error("Browser bundle missing");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/" || url.pathname === "/isolated/contacts")
			return new Response(
				`<!doctype html><html><head><meta charset="utf-8"><title>Isolated independent contacts</title><style>body{font-family:Arial;margin:16px}table{width:100%}button{margin:2px}section{border:1px solid #ccc;padding:12px;margin:12px 0}</style></head><body><div id="root" data-token="${token}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: { "content-type": "text/html", "cache-control": "no-store" },
				},
			);
		if (request.headers.get("x-fixture-token") !== token)
			return new Response("Fixture token required", { status: 403 });
		if (url.pathname === "/fixture" && request.method === "POST") {
			const input = await request.json();
			mode = input.mode;
			return Response.json({ mode });
		}
		if (url.pathname === "/fixture")
			return Response.json({
				mode,
				calls,
				mutations,
				deleted,
				records: [...records.values()],
				sendingEnabled: false,
				database: "none",
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
			records.clear();
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 100);
			return Response.json({ cleaned: true });
		}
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
console.log(
	JSON.stringify({
		url: server.url.toString(),
		token,
		database: "none",
		sendingEnabled: false,
	}),
);
