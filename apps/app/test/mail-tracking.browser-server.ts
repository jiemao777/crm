import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	trackingDetailPageInput,
	trackingListPageInput,
} from "../../api/src/mail-automation/mail-tracking.contracts";

const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing CSS file after --stylesheet.");
const outcomes = [
	"ACCEPTED",
	"REJECTED",
	"PARTIAL",
	"UNKNOWN",
	"SUBMITTING",
	"RELEASED",
] as const;
type Event = { id: string; openedAt: string; country: string | null };
type Row = {
	id: string;
	createdAt: string;
	subject: string;
	fromEmail: string;
	outcome: (typeof outcomes)[number];
	openCount: number;
	firstOpenedAt: string | null;
	lastOpenedAt: string | null;
	events: Event[];
};
function rows(member: string): Row[] {
	return Array.from({ length: 106 }, (_, index) => {
		const number = index + 1;
		const id = `${member}-tracking-${number}`;
		const events =
			number % 2
				? Array.from({ length: 106 }, (_, ordinal) => ({
						id: `${id}-event-${ordinal + 1}`,
						openedAt: new Date(
							Date.UTC(2026, 9, 9) - ordinal * 900_000,
						).toISOString(),
						country: `${member}-event-${number}-${ordinal + 1}`,
					}))
				: [];
		return {
			id,
			subject: `${member}-private-tracking-${number}`,
			fromEmail: `${member}@example.test`,
			createdAt: new Date(
				Date.UTC(2026, 9, 8, 12) - index * 1000,
			).toISOString(),
			outcome: outcomes[index % outcomes.length] ?? "ACCEPTED",
			openCount: events.length,
			firstOpenedAt: events.at(-1)?.openedAt ?? null,
			lastOpenedAt: events[0]?.openedAt ?? null,
			events,
		};
	});
}
const members = new Map([
	["member-a", rows("member-a")],
	["member-b", rows("member-b")],
]);
let member = "member-a";
let readable = true;
type Failure = "FORBIDDEN" | "NOT_FOUND" | "INTERNAL_SERVER_ERROR" | undefined;
let accessError: Failure;
let listError: Failure;
let detailError: Failure;
let listDelay = 0;
let detailDelay = 0;
let emptyBudget = false;
let listInvalidCursor = false;
let eventInvalidCursor = false;
let mutationAttempts = 0;
const controls: string[] = [];
const queryCalls: {
	path: string;
	member: string;
	input?: unknown;
	result: string;
}[] = [];
const listPages: {
	member: string;
	input: unknown;
	ids: string[];
	nextCursor: string | null;
}[] = [];
const eventPages: {
	member: string;
	input: unknown;
	ids: string[];
	nextCursor: string | null;
}[] = [];
function failure(code: Failure) {
	if (code)
		throw new TRPCError({
			code,
			message:
				code === "FORBIDDEN"
					? "Current tracking access denied."
					: "Current tracking query unavailable.",
		});
}
function current(userId: string) {
	if (!userId || !members.has(userId))
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "Current fixture identity unavailable.",
		});
	if (!readable)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Current tracking access denied.",
		});
	return members.get(userId) ?? [];
}
async function query<T>(
	path: string,
	userId: string,
	input: unknown,
	code: Failure,
	result: () => T,
	delay = 0,
) {
	try {
		failure(code);
		const value = structuredClone(result());
		if (delay) await Bun.sleep(delay);
		queryCalls.push({ path, member: userId, input, result: "OK" });
		return value;
	} catch (error) {
		queryCalls.push({
			path,
			member: userId,
			input,
			result: error instanceof TRPCError ? error.code : "ERROR",
		});
		throw error;
	}
}
function key(value: unknown) {
	return new Bun.CryptoHasher("sha256")
		.update(JSON.stringify(value))
		.digest("hex")
		.slice(0, 24);
}
function cursorStart(
	cursor: string | undefined,
	prefix: string,
	ids: string[],
	invalid: boolean,
) {
	if (!cursor) return 0;
	if (invalid || !cursor.startsWith(`${prefix}|`))
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "History cursor is unavailable. Refresh history.",
		});
	const boundary = cursor.slice(prefix.length + 1);
	const index = ids.indexOf(boundary);
	if (index < 0)
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "History cursor is unavailable. Refresh history.",
		});
	return index + 1;
}
const t = initTRPC.context<{ userId: string }>().create();
const router = t.router({
	access: t.router({
		me: t.procedure.query(({ ctx }) =>
			query("access.me", ctx.userId, undefined, accessError, () => ({
				userId: ctx.userId,
				systemRole: "member",
				enabled: true,
				policyVersion: 1,
				memberVersion: 1,
				teamIds: [],
				roles: [],
				grants: readable
					? [{ resource: "mail", action: "read", scope: "own" }]
					: [],
			})),
		),
	}),
	mailAutomation: t.router({
		trackingListPage: t.procedure
			.input(trackingListPageInput)
			.query(({ ctx, input }) =>
				query(
					"mailAutomation.trackingListPage",
					ctx.userId,
					input,
					listError,
					() => {
						const filtered = current(ctx.userId).filter(
							(row) =>
								(input.outcome === "ALL" || row.outcome === input.outcome) &&
								(input.opened === "ALL" ||
									row.events.length > 0 === (input.opened === "OPENED")) &&
								((!input.openedAfter && !input.openedBefore) ||
									row.events.some(
										(event) =>
											(!input.openedAfter ||
												event.openedAt >= input.openedAfter) &&
											(!input.openedBefore ||
												event.openedAt < input.openedBefore),
									)),
						);
						const prefix = key([
							ctx.userId,
							input.opened,
							input.outcome,
							input.openedAfter,
							input.openedBefore,
						]);
						if (emptyBudget && !input.cursor) {
							const result = { items: [], nextCursor: `${prefix}|budget` };
							listPages.push({
								member: ctx.userId,
								input,
								ids: [],
								nextCursor: result.nextCursor,
							});
							return result;
						}
						const start =
							emptyBudget && input.cursor === `${prefix}|budget`
								? 0
								: cursorStart(
										input.cursor,
										prefix,
										filtered.map((row) => row.id),
										listInvalidCursor,
									);
						const page = filtered.slice(start, start + input.limit);
						const nextCursor =
							filtered.length > start + input.limit && page.at(-1)
								? `${prefix}|${page.at(-1)?.id}`
								: null;
						const items = page.map(({ events, ...row }) => row);
						listPages.push({
							member: ctx.userId,
							input,
							ids: items.map((row) => row.id),
							nextCursor,
						});
						return { items, nextCursor };
					},
					listDelay,
				),
			),
		trackingDetailPage: t.procedure
			.input(trackingDetailPageInput)
			.query(({ ctx, input }) =>
				query(
					"mailAutomation.trackingDetailPage",
					ctx.userId,
					input,
					detailError,
					() => {
						const row = current(ctx.userId).find(
							(row) => row.id === input.trackingId,
						);
						if (!row)
							throw new TRPCError({
								code: "NOT_FOUND",
								message: "Tracking record unavailable.",
							});
						const prefix = key([ctx.userId, row.id]);
						const start = cursorStart(
							input.cursor,
							prefix,
							row.events.map((event) => event.id),
							eventInvalidCursor,
						);
						const items = row.events.slice(start, start + input.limit);
						const nextCursor =
							row.events.length > start + input.limit && items.at(-1)
								? `${prefix}|${items.at(-1)?.id}`
								: null;
						eventPages.push({
							member: ctx.userId,
							input,
							ids: items.map((event) => event.id),
							nextCursor,
						});
						return {
							id: row.id,
							openCount: row.openCount,
							events: { items, nextCursor },
						};
					},
					detailDelay,
				),
			),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-tracking.browser.tsx", import.meta.url).pathname.replace(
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
if (!script) throw new Error("Tracking browser bundle missing");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/") {
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Isolated mail tracking</title>${stylesheetPath ? '<link rel="stylesheet" href="/styles.css">' : ""}<body><div id="root" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html;charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		}
		if (url.pathname === "/styles.css" && stylesheetPath)
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/probe")
			return Response.json({
				member,
				readable,
				controls,
				queryCalls,
				listPages,
				eventPages,
				listDelay,
				detailDelay,
				emptyBudget,
				mutationAttempts,
				database: "none",
				providerSending: false,
				filesWritten: [],
				fixtures: { trackingRowsPerMember: 106, eventsPerOpenedRow: 106 },
			});
		if (url.pathname === "/control" && request.method === "POST") {
			const input: unknown = await request.json();
			if (
				!input ||
				typeof input !== "object" ||
				!("mode" in input) ||
				typeof input.mode !== "string"
			)
				return new Response("Invalid fixture control", { status: 400 });
			const mode = input.mode;
			controls.push(mode);
			switch (mode) {
				case "list-forbidden":
					listError = "FORBIDDEN";
					break;
				case "list-error":
					listError = "INTERNAL_SERVER_ERROR";
					break;
				case "detail-forbidden":
					detailError = "FORBIDDEN";
					break;
				case "detail-not-found":
					detailError = "NOT_FOUND";
					break;
				case "detail-error":
					detailError = "INTERNAL_SERVER_ERROR";
					break;
				case "access-forbidden":
					accessError = "FORBIDDEN";
					break;
				case "read-off":
					readable = false;
					break;
				case "empty-identity":
					member = "";
					break;
				case "member":
					member = member === "member-a" ? "member-b" : "member-a";
					break;
				case "slow-list":
					listDelay = 1400;
					break;
				case "slow-detail":
					detailDelay = 1400;
					break;
				case "empty-budget":
					emptyBudget = true;
					break;
				case "remove-list-cursor":
					listInvalidCursor = true;
					break;
				case "remove-event-cursor":
					eventInvalidCursor = true;
					break;
				case "restore":
					member = "member-a";
					readable = true;
					accessError = undefined;
					listError = undefined;
					detailError = undefined;
					listDelay = 0;
					detailDelay = 0;
					emptyBudget = false;
					listInvalidCursor = false;
					eventInvalidCursor = false;
					break;
				default:
					return new Response("Unknown fixture mode", { status: 400 });
			}
			return Response.json({ mode, member, readable });
		}
		if (url.pathname.startsWith("/api/trpc")) {
			if (request.method !== "GET") {
				mutationAttempts++;
				return new Response("Tracking fixture has no mutations", {
					status: 405,
				});
			}
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({ userId: member }),
			});
		}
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
		bytes: script.size,
	}),
);
