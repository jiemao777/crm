import { parseEnv } from "node:util";
import { MAIL_TRANSLATION_CODES } from "@crm/db/mail-translation";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import {
	mailCountsInput,
	threadListInput,
} from "../../api/src/google/google.contracts";
import {
	subordinateAccountsInput,
	subordinateFoldersInput,
	subordinateGroupsInput,
	subordinateThreadInput,
	subordinateThreadsInput,
} from "../../api/src/google/mail-subordinates.contracts";
import type { RouterOutputs } from "../lib/trpc/types";

const liveTranslation = Bun.argv.includes("--live-translation");
const translationBody =
	"Hello Alex, please confirm 24 glass bottles at USD 3.50 each. Delivery is November 10, 2026. Thank you.";
const translationHtml =
	'<p>Hello Alex,</p><table><tr><th>Product</th><th>Quantity</th><th>Unit price</th></tr><tr><td>Glass bottles</td><td>24</td><td>USD 3.50</td></tr></table><p>Delivery is November 10, 2026.</p><p><a href="https://example.test/order">View order</a></p><img src="cid:fixture-cid" alt="Inline attachment"><p>Thank you.</p>';
const translationCalls: { language: string; subordinateId: string }[] = [];

const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet after --stylesheet.");

let labelsForbidden = false;
let foldersForbidden = false;
let viewerId = "search-fixture-current-user";
let labelDelay = 100;
let mutationAttempts = 0;
let groupsForbidden = false;
let subordinatesForbidden = false;
const controls: string[] = [];
const queryCalls: { path: string; input: unknown; result: string }[] = [];
const organization: RouterOutputs["mailOrganization"]["list"] = {
	folders: [],
	rules: [],
	blacklist: [],
	accounts: [],
	labels: Array.from({ length: 26 }, (_, index) => ({
		id: `label-${String(index + 1).padStart(2, "0")}`,
		userId: "search-fixture-current-user",
		name:
			index === 0
				? "重点客户 Priority customers"
				: index === 1
					? "报价跟进 Quote follow-up"
					: index === 2
						? "待确认交货时间 Awaiting confirmation of the delivery schedule"
						: `个人标签 Personal label ${index + 1}`,
		color: "blue",
		version: 1,
		createdAt: "2026-10-08T00:00:00.000Z",
		updatedAt: "2026-10-08T00:00:00.000Z",
	})),
};
const t = initTRPC.create();
const router = t.router({
	mailSettings: t.router({
		preferences: t.procedure
			.input(z.object({}))
			.query(() => ({ effective: { timeZone: "Asia/Shanghai" } })),
	}),
	mailAccounts: t.router({
		list: t.procedure.query(() => ({
			items: [
				{
					id: "fixture-main",
					email: "primary@example.test",
					canRead: true,
					enabled: true,
					owned: true,
				},
			],
		})),
	}),
	companies: t.router({
		options: t.procedure
			.input(z.object({ q: z.string().optional() }))
			.query(() => []),
	}),
	contacts: t.router({
		list: t.procedure
			.input(z.object({ company: z.string(), pageSize: z.number() }))
			.query(() => ({ rows: [], total: 0 })),
	}),
	mailSubordinates: t.router({
		labels: t.procedure.input(subordinateFoldersInput).query(({ input }) => {
			if (subordinatesForbidden)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "没有查看该下属邮件的权限",
				});
			const owners = input.subordinateId
				? [input.subordinateId]
				: ["fixture-direct", "fixture-nested"];
			queryCalls.push({ path: "mailSubordinates.labels", input, result: "OK" });
			return owners
				.filter(
					(userId) =>
						!input.mailboxAccountIds?.length ||
						input.mailboxAccountIds.includes(`account-${userId}`),
				)
				.map((userId) => ({
					id: `label-${userId}`,
					userId,
					name: userId === "fixture-direct" ? "重点客户" : "报价跟进",
				}));
		}),
		groups: t.procedure.input(subordinateGroupsInput).query(({ input }) => {
			if (groupsForbidden) {
				queryCalls.push({
					path: "mailSubordinates.groups",
					input,
					result: "FORBIDDEN",
				});
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "没有查看该下属邮件的权限",
				});
			}
			const owners = input.subordinateId
				? [input.subordinateId]
				: input.departmentId === "fixture-child"
					? ["fixture-nested"]
					: ["fixture-direct", "fixture-nested", "fixture-empty"];
			queryCalls.push({ path: "mailSubordinates.groups", input, result: "OK" });
			return {
				groups: owners.map((subordinateId) => {
					const selected = input.mailboxAccountIds?.length
						? input.mailboxAccountIds.includes(`account-${subordinateId}`)
						: true;
					const count =
						!selected ||
						input.q === "无匹配" ||
						subordinateId === "fixture-empty"
							? 0
							: subordinateId === "fixture-direct"
								? 51
								: 2;
					return {
						subordinateId,
						messageCount:
							count + (count && subordinateId === "fixture-direct" ? 1 : 0),
						threadCount: count,
						mailboxAccountIds:
							input.mailboxAccountIds?.length && selected
								? [`account-${subordinateId}`]
								: undefined,
					};
				}),
			};
		}),
		folders: t.procedure.input(subordinateFoldersInput).query(({ input }) => {
			queryCalls.push({
				path: "mailSubordinates.folders",
				input,
				result: "OK",
			});
			return [{ value: "fixture-folder", label: "客户往来" }];
		}),
		accounts: t.procedure.input(subordinateAccountsInput).query(({ input }) => {
			const owners = input.subordinateId
				? [input.subordinateId]
				: input.departmentId === "fixture-child"
					? ["fixture-nested"]
					: ["fixture-direct", "fixture-nested"];
			queryCalls.push({
				path: "mailSubordinates.accounts",
				input,
				result: "OK",
			});
			return owners.map((userId) => ({
				id: `account-${userId}`,
				email: `${userId}@example.test`,
				userId,
			}));
		}),
		members: t.procedure.query(() =>
			subordinatesForbidden
				? { members: [], departments: [] }
				: {
						members: [
							{
								id: "fixture-empty",
								name: "暂无往来成员",
								email: "empty@example.test",
								canDownload: false,
							},
							{
								id: "fixture-direct",
								name: "直属下属",
								email: "direct@example.test",
								canDownload: false,
							},
							{
								id: "fixture-nested",
								name: "下级部门成员",
								email: "nested@example.test",
								canDownload: true,
							},
						],
						departments: [
							{ id: "fixture-department", name: "销售部门", parentId: null },
							{
								id: "fixture-child",
								name: "销售子部门",
								parentId: "fixture-department",
							},
						],
					},
		),
		threads: t.procedure.input(subordinateThreadsInput).query(({ input }) => {
			if (subordinatesForbidden)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "没有查看该下属邮件的权限",
				});
			queryCalls.push({
				path: "mailSubordinates.threads",
				input,
				result: "OK",
			});
			const owners = input.subordinateId
				? [input.subordinateId]
				: input.departmentId === "fixture-child"
					? ["fixture-nested"]
					: ["fixture-direct", "fixture-nested"];
			const rows = owners.map((owner) => ({
				id: `thread-${owner}`,
				subordinateId: owner,
				subject: "隔离夹具邮件",
				messageCount: 1,
				attachmentCount: 0,
				canManage: false,
				firstMessageAt: "2026-10-12T00:00:00Z",
				lastMessageAt: "2026-10-12T00:00:00Z",
				unread: false,
				starred: false,
				linked: false,
				company: null,
				contact: null,
				latest: {
					direction: "INBOUND",
					fromName: "测试发件人",
					fromEmail: "sender@example.test",
					recipients: [],
					snippet: "Synthetic mail",
				},
			}));
			if (!input.recentDays) {
				const all =
					input.q === "分页验收"
						? Array.from({ length: 53 }, (_, index) => ({
								...rows[index % rows.length]!,
								id: `page-thread-${index}`,
								subject: `分页邮件 ${index + 1}`,
							}))
						: rows;
				const page = input.page ?? 1;
				return {
					threads: all.slice((page - 1) * input.limit, page * input.limit),
					total: all.length,
					pages: Math.ceil(all.length / input.limit),
					page,
					nextCursor: null,
				};
			}
			const complete = rows.flatMap((row) =>
				Array.from(
					{ length: row.subordinateId === "fixture-direct" ? 51 : 2 },
					(_, index) => ({
						...row,
						messageCount:
							row.subordinateId === "fixture-direct" && index === 0 ? 2 : 1,
						id: index ? `${row.id}-${index + 1}` : row.id,
						subject: `隔离夹具邮件 ${index + 1}`,
					}),
				),
			);
			const start = input.cursor ? Number(input.cursor) : 0;
			const end = start + input.limit;
			return {
				threads: complete.slice(start, end),
				nextCursor: end < complete.length ? String(end) : null,
			};
		}),
		thread: t.procedure.input(subordinateThreadInput).query(({ input }) => {
			if (subordinatesForbidden)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "没有查看该下属邮件的权限",
				});
			queryCalls.push({ path: "mailSubordinates.thread", input, result: "OK" });
			return {
				id: input.threadId,
				subject: "隔离夹具邮件详情",
				company:
					input.subordinateId === "fixture-nested"
						? {
								id: "fixture-company",
								name: "合成验收客户",
								timezone: "Asia/Shanghai",
								poolState: "PRIVATE",
							}
						: null,
				contact: null,
				canManage: false,
				canReply: false,
				canDownload: input.subordinateId === "fixture-nested",
				messages: [
					{
						id: "fixture-message",
						direction: "INBOUND",
						fromName: "测试发件人",
						fromEmail: "sender@example.test",
						fromImageUrl: null,
						sentAt: "2026-10-12T00:00:00Z",
						body: liveTranslation
							? translationBody
							: "Synthetic subordinate mail body",
						bodyHtml: liveTranslation
							? translationHtml
							: "<div style='font-size:16px'><p>Synthetic subordinate mail body</p><p>Readonly message layout acceptance.</p><table><tr><td>Reference</td><td>Synthetic-only</td></tr></table><img src='cid:fixture-cid' alt='Inline attachment'></div>",
						recipients: [
							{ name: "测试下属", email: "member@example.test", type: "TO" },
						],
						attachments: [
							{
								id: "fixture-attachment",
								filename: "readonly-example.txt",
								mimeType: "text/plain",
								size: 32,
								contentId: "fixture-cid",
							},
						],
					},
				],
			};
		}),
	}),

	mailOrganization: t.router({
		list: t.procedure.query(async () => {
			await Bun.sleep(labelDelay);
			queryCalls.push({
				path: "mailOrganization.list",
				input: null,
				result: labelsForbidden ? "FORBIDDEN" : "OK",
			});
			if (labelsForbidden)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Personal label access revoked in the memory fixture.",
				});
			return {
				...organization,
				labels: organization.labels.map((label) => ({
					...label,
					userId: viewerId,
					id:
						viewerId === "search-fixture-current-user"
							? label.id
							: `other-${label.id}`,
					name:
						viewerId === "search-fixture-current-user"
							? label.name
							: `另一用户 Other viewer ${label.name}`,
				})),
			};
		}),
	}),
	google: t.router({
		readMailAssist: t.procedure
			.input(
				z.object({
					messageId: z.literal("fixture-message"),
					subordinateId: z.enum(["fixture-direct", "fixture-nested"]),
					action: z.literal("translate"),
					language: z.enum(MAIL_TRANSLATION_CODES),
				}),
			)
			.mutation(async ({ input }) => {
				if (!liveTranslation || subordinatesForbidden)
					throw new TRPCError({ code: "FORBIDDEN" });
				const root = new URL("../../../", import.meta.url);
				const values = parseEnv(await Bun.file(new URL(".env", root)).text());
				const profile = await Bun.file(
					new URL(".scratch/ingcho-local-runtime.json", root),
				).json();
				if (!values.AGENT_BRIDGE_SECRET || !Number.isInteger(profile.agentPort))
					throw new Error("Local Agent is not configured");
				const response = await fetch(
					`http://127.0.0.1:${profile.agentPort}/internal/crm/mail-assist`,
					{
						method: "POST",
						headers: {
							authorization: `Bearer ${values.AGENT_BRIDGE_SECRET}`,
							"content-type": "application/json",
						},
						body: JSON.stringify({
							action: "translate-message",
							language: input.language,
							subject: "Synthetic translation acceptance",
							instruction: "",
							context: "",
							body: translationBody,
							html: translationHtml,
						}),
						signal: AbortSignal.timeout(180000),
					},
				);
				if (!response.ok) throw new Error("Live translation failed");
				const result = await response.json();
				if (subordinatesForbidden) throw new TRPCError({ code: "FORBIDDEN" });
				translationCalls.push({
					language: input.language,
					subordinateId: input.subordinateId,
				});
				return result;
			}),
		mailCounts: t.procedure.input(mailCountsInput).query(({ input }) => {
			queryCalls.push({
				path: "google.mailCounts",
				input,
				result: foldersForbidden ? "FORBIDDEN" : "OK",
			});
			if (foldersForbidden)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Provider folder access revoked in the memory fixture.",
				});
			return [
				{ path: "inbox", kind: "INBOX", total: 0, unread: 0 },
				{ path: "sent", kind: "SENT", total: 0, unread: 0 },
				{ path: "Projects/报价跟进", kind: "OTHER", total: 0, unread: 0 },
				{ path: "Customer Archive 2026", kind: "OTHER", total: 0, unread: 0 },
			] satisfies RouterOutputs["google"]["mailCounts"];
		}),
		threads: t.procedure.input(threadListInput).query(({ input }) => {
			queryCalls.push({ path: "google.threads", input, result: "OK" });
			return {
				page: 1,
				total: 0,
				pages: 1,
				threads: [],
				nextCursor: null,
			} satisfies RouterOutputs["google"]["threads"];
		}),
	}),
});

const build = await Bun.build({
	entrypoints: [
		new URL("./mail-search.browser.tsx", import.meta.url).pathname.replace(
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
const componentStyles = build.outputs.filter((output) =>
	output.path.endsWith(".css"),
);
if (!script) throw new Error("Mail search browser bundle missing.");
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
		if (
			url.pathname === "/" ||
			url.pathname === "/search" ||
			url.pathname === "/mail" ||
			url.pathname === "/mail/subordinates" ||
			url.pathname === "/subordinates"
		) {
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Advanced mail search memory fixture</title>${stylesheetPath ? '<link rel="stylesheet" href="/style.css">' : ""}<link rel="stylesheet" href="/components.css"><body><div id="root" data-language="${language}"></div><script type="module" src="/bundle.js"></script></body></html>`,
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
		if (url.pathname === "/components.css")
			return new Response(
				(
					await Promise.all(componentStyles.map((output) => output.text()))
				).join("\n"),
				{ headers: { "content-type": "text/css" } },
			);
		if (
			url.pathname ===
			"/api/mail/attachments/subordinate/fixture-nested/fixture-attachment"
		) {
			if (subordinatesForbidden)
				return new Response("Forbidden", { status: 403 });
			if (url.searchParams.has("preview"))
				return new Response(
					Buffer.from(
						"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1cAAAAASUVORK5CYII=",
						"base64",
					),
					{ headers: { "content-type": "image/png" } },
				);
			return new Response("Synthetic readonly attachment", {
				headers: {
					"content-type": "text/plain",
					"content-disposition": "attachment; filename=readonly-example.txt",
				},
			});
		}
		if (url.pathname === "/style.css" && stylesheetPath)
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (url.pathname === "/probe")
			return Response.json({
				labelsForbidden,
				foldersForbidden,
				groupsForbidden,
				viewerId,
				labelDelay,
				queryCalls,
				mutationCount: 0,
				mutationAttempts,
				translationCalls,
				liveTranslation,
				controls,
				database: "none",
				providerSending: false,
				filesWritten: [],
			});
		if (
			request.method === "POST" &&
			[
				"/revoke-labels",
				"/revoke-folders",
				"/revoke-groups",
				"/revoke-subordinates",
				"/slow-labels",
				"/switch-viewer",
				"/restore",
			].includes(url.pathname)
		) {
			controls.push(url.pathname);
			if (url.pathname === "/revoke-labels") labelsForbidden = true;
			if (url.pathname === "/revoke-folders") foldersForbidden = true;
			if (url.pathname === "/revoke-groups") groupsForbidden = true;
			if (url.pathname === "/revoke-subordinates") subordinatesForbidden = true;
			if (url.pathname === "/slow-labels") labelDelay = 1500;
			if (url.pathname === "/switch-viewer")
				viewerId =
					viewerId === "search-fixture-current-user"
						? "search-fixture-other-user"
						: "search-fixture-current-user";
			if (url.pathname === "/restore") {
				subordinatesForbidden = false;
				labelsForbidden = false;
				foldersForbidden = false;
				groupsForbidden = false;
				labelDelay = 100;
			}
			return Response.json({
				control: url.pathname,
				labelsForbidden,
				viewerId,
			});
		}
		if (url.pathname.startsWith("/api/trpc")) {
			if (
				request.method !== "GET" &&
				!(liveTranslation && url.pathname === "/api/trpc/google.readMailAssist")
			) {
				mutationAttempts++;
				return new Response("Mutations are blocked in this memory fixture.", {
					status: 403,
				});
			}
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		}
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 100);
			return Response.json({ cleaned: true, filesWritten: [] });
		}
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false, filesWritten: [] })}\n`,
);
