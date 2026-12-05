import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	mailImportAction,
	mailImportEntriesInput,
	mailImportListPageInput,
} from "../../api/src/mail-import/mail-import.contracts";
import {
	importHistoryCursor,
	parseImportHistoryCursor,
} from "../../api/src/mail-import/mail-import-history";
import type { ImportJob } from "../app/(app)/[slug]/mail/mail-import-dialog";

const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet file after --stylesheet.");

let member = "member-a";
let writable = true;
let jobsError: "FORBIDDEN" | "INTERNAL_SERVER_ERROR" | undefined;
let organizationError: "FORBIDDEN" | "INTERNAL_SERVER_ERROR" | undefined;
let ledgerError: "FORBIDDEN" | "INTERNAL_SERVER_ERROR" | undefined;
let ledgerDelay = 180;
let jobsDelay = 120;
let historyCount = Bun.argv.includes("--history") ? 106 : 2;
let version = 1;
let removed = false;
let removedCursor = false;
let mutationAttempts = 0;
let uploadAttempts = 0;
const controls: string[] = [];
const queryCalls: {
	path: string;
	input?: unknown;
	member: string;
	result: string;
}[] = [];

function jobsFor(userId: string): (ImportJob & { createdAt: Date })[] {
	return Array.from({ length: historyCount }, (_, index) => index + 1)
		.filter((index) => index !== 1 || !removed)
		.filter((index) => index !== 20 || !removedCursor)
		.map((index) => ({
			id: `${userId}-job-${index}`,
			createdAt: new Date(
				Date.parse("2026-10-08T12:00:00.000Z") - index * 1000,
			),
			mailboxAccountId: `${userId}-account`,
			filename: `${userId}-private-archive-${index}.zip`,
			size: "10240",
			status: index === 1 ? "FAILED" : "COMPLETED",
			version,
			total: 41,
			imported: 39,
			duplicates: 1,
			failed: 1,
			pending: 0,
			lastError: null,
			cancelRequested: false,
			storageDeletedAt:
				index > 2 && index < 105 ? "2026-10-08T11:00:00.000Z" : null,
			options: {
				mailboxAccountId: `${userId}-account`,
				folderId: `${userId}-folder`,
				skipRules: true,
				skipAutomation: true,
				autoCreate: false,
			},
		}));
}

function failure(code: "FORBIDDEN" | "INTERNAL_SERVER_ERROR" | undefined) {
	if (code)
		throw new TRPCError({
			code,
			message:
				code === "FORBIDDEN"
					? "当前内存身份没有此读取权限。"
					: "内存查询暂时失败，请刷新。",
		});
}

const t = initTRPC.create();
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => {
			queryCalls.push({ path: "access.me", member, result: "OK" });
			return {
				userId: member,
				systemRole: "member",
				enabled: true,
				policyVersion: 1,
				memberVersion: writable ? 1 : 2,
				teamIds: [],
				roles: [],
				grants: [
					{ resource: "mail", action: "read", scope: "own" },
					...(writable
						? [{ resource: "mail", action: "update", scope: "own" }]
						: []),
				],
			};
		}),
	}),
	mailOrganization: t.router({
		list: t.procedure.query(async () => {
			const userId = member;
			const code = organizationError;
			await Bun.sleep(120);
			queryCalls.push({
				path: "mailOrganization.list",
				member: userId,
				result: code ?? "OK",
			});
			failure(code);
			return {
				accounts: [
					{
						id: `${userId}-account`,
						email: `${userId}-private@example.test`,
						label: `${userId}-private-account`,
						enabled: true,
					},
				],
				folders: [
					{
						id: `${userId}-folder`,
						name: `${userId}-private-folder`,
						mailboxAccountId: `${userId}-account`,
						parentId: null,
					},
				],
				labels: [],
				rules: [],
				blacklist: [],
			};
		}),
	}),
	mailImport: t.router({
		listPage: t.procedure
			.input(mailImportListPageInput)
			.query(async ({ input }) => {
				const userId = member;
				const code = jobsError;
				const rows = jobsFor(userId);
				const boundary = input.cursor
					? parseImportHistoryCursor(input.cursor)
					: undefined;
				const offset = boundary
					? rows.findIndex(
							(job) =>
								job.id === boundary.id &&
								job.createdAt.getTime() === boundary.createdAt.getTime(),
						)
					: -1;
				const invalidCursor = !!input.cursor && (!boundary || offset < 0);
				await Bun.sleep(jobsDelay);
				queryCalls.push({
					path: "mailImport.listPage",
					input,
					member: userId,
					result: code ?? (invalidCursor ? "BAD_REQUEST" : "OK"),
				});
				failure(code);
				if (invalidCursor)
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "Import history cursor is unavailable. Refresh history.",
					});
				const remaining = rows.slice(offset + 1);
				const items = remaining.slice(0, input.limit);
				const last = items.at(-1);
				return {
					items,
					nextCursor:
						remaining.length > input.limit && last
							? importHistoryCursor(last)
							: null,
				};
			}),
		list: t.procedure.query(async () => {
			const userId = member;
			const code = jobsError;
			const rows = jobsFor(userId);
			await Bun.sleep(120);
			queryCalls.push({
				path: "mailImport.list",
				member: userId,
				result: code ?? "OK",
			});
			failure(code);
			return rows;
		}),
		entries: t.procedure
			.input(mailImportEntriesInput)
			.query(async ({ input }) => {
				const userId = member;
				const code = ledgerError;
				const exists = jobsFor(userId).some((job) => job.id === input.id);
				await Bun.sleep(ledgerDelay);
				queryCalls.push({
					path: "mailImport.entries",
					input,
					member: userId,
					result: code ?? (exists ? "OK" : "FORBIDDEN"),
				});
				failure(code ?? (exists ? undefined : "FORBIDDEN"));
				const start = (input.cursor ?? -1) + 1;
				const items = Array.from(
					{ length: Math.min(input.limit, 41 - start) },
					(_, offset) => ({
						id: `${input.id}-entry-${start + offset}`,
						ordinal: start + offset,
						entryKey: `${input.id}-private-entry-${start + offset}.eml`,
						status: "IMPORTED",
						rfcMessageId: `<${input.id}-entry-${start + offset}@example.test>`,
						messageId: null,
						error: null,
						size: "100",
						updatedAt: "2026-10-08T12:00:00.000Z",
					}),
				);
				return {
					items,
					nextCursor:
						start + items.length < 41 ? items.at(-1)?.ordinal : undefined,
				};
			}),
		cancel: t.procedure.input(mailImportAction).mutation(() => {
			mutationAttempts++;
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "内存任务无需取消。",
			});
		}),
		retry: t.procedure.input(mailImportAction).mutation(() => {
			mutationAttempts++;
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "内存任务无需重试。",
			});
		}),
	}),
});

const build = await Bun.build({
	entrypoints: [
		new URL(
			"./mail-import-privacy.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Mail import privacy browser bundle missing.");
if (Bun.argv.includes("--build-only")) {
	process.stdout.write(
		`${JSON.stringify({ build: "passed", database: "none", providerSending: false, bytes: script.size })}\n`,
	);
	process.exit(0);
}

const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/") {
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mail import privacy memory fixture</title>${stylesheetPath ? '<link rel="stylesheet" href="/style.css">' : ""}<body><div id="root" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html;charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		}
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/style.css" && stylesheetPath)
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (url.pathname === "/probe")
			return Response.json({
				member,
				writable,
				jobsError,
				organizationError,
				ledgerError,
				ledgerDelay,
				jobsDelay,
				historyCount,
				version,
				removed,
				removedCursor,
				mutationAttempts,
				uploadAttempts,
				queryCalls,
				controls,
				database: "none",
				providerSending: false,
				filesWritten: [],
			});
		if (url.pathname === "/control" && request.method === "POST") {
			const body: unknown = await request.json();
			if (
				!body ||
				typeof body !== "object" ||
				!("mode" in body) ||
				typeof body.mode !== "string"
			)
				return new Response("Invalid fixture control.", { status: 400 });
			const mode = body.mode;
			controls.push(mode);
			if (mode === "jobs-forbidden") jobsError = "FORBIDDEN";
			else if (mode === "jobs-error") jobsError = "INTERNAL_SERVER_ERROR";
			else if (mode === "org-forbidden") organizationError = "FORBIDDEN";
			else if (mode === "org-error")
				organizationError = "INTERNAL_SERVER_ERROR";
			else if (mode === "ledger-forbidden") ledgerError = "FORBIDDEN";
			else if (mode === "ledger-error") ledgerError = "INTERNAL_SERVER_ERROR";
			else if (mode === "slow-ledger") ledgerDelay = 2000;
			else if (mode === "slow-history") jobsDelay = 2000;
			else if (mode === "history") historyCount = 106;
			else if (mode === "member")
				member = member === "member-a" ? "member-b" : "member-a";
			else if (mode === "empty-identity") member = "";
			else if (mode === "bump-version") version++;
			else if (mode === "remove-job") removed = true;
			else if (mode === "remove-history-cursor") removedCursor = true;
			else if (mode === "write-off") writable = false;
			else if (mode === "restore") {
				member ||= "member-a";
				jobsError = undefined;
				organizationError = undefined;
				ledgerError = undefined;
				writable = true;
				ledgerDelay = 180;
				jobsDelay = 120;
				removed = false;
				removedCursor = false;
			} else return new Response("Unknown fixture control.", { status: 400 });
			return Response.json({
				control: mode,
				database: "none",
				providerSending: false,
			});
		}
		if (
			url.pathname === "/api/mail/imports/upload" &&
			request.method === "POST"
		) {
			uploadAttempts++;
			return Response.json(
				{ message: "内存验收禁止文件上传。" },
				{ status: 403 },
			);
		}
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
			}, 100);
			return Response.json({
				cleaned: true,
				database: "none",
				providerSending: false,
				filesWritten: [],
			});
		}
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false, filesWritten: [] })}\n`,
);
