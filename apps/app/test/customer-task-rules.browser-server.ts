import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import type { FollowTaskTarget } from "../app/(app)/[slug]/companies/settings/customer-follow-task-target-editor";

const t = initTRPC.create();
let mode = "normal";
const calls: unknown[] = [];
const rules = [
	{
		id: "rule-one",
		name: "隔离跟进规则",
		creator: { id: "task-rules-fixture", name: "隔离创建人" },
		description: "SearchCase",
		enabled: true,
		roleIds: ["role-one"],
		executorMode: "ROLE",
		memberIds: [] as string[],
		target: { mode: "ALL" } as FollowTaskTarget,
		days: 30,
		reminderDays: 3,
		version: 1,
		createdAt: "2026-10-09T00:00:00Z",
		updatedAt: "2026-10-09T00:00:00Z",
	},
];
const router = t.router({
	access: t.router({
		me: t.procedure.query(() => ({
			userId: "task-rules-fixture",
			enabled: true,
			systemRole: "member",
			grants: [
				...(mode === "no-read"
					? []
					: [{ resource: "company", action: "read", scope: "all" }]),
				{ resource: "settings", action: "read", scope: "all" },
				...(mode === "readonly"
					? []
					: [{ resource: "settings", action: "manage", scope: "all" }]),
			],
		})),
	}),
	customerSettings: t.router({
		myFollowTasks: t.procedure
			.input(
				z.object({
					q: z.string(),
					status: z.string().optional(),
					page: z.number(),
					pageSize: z.number(),
				}),
			)
			.query(({ input }) => {
				calls.push({ tasks: input });
				if (mode === "no-read")
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "隔离验收：客户读取已撤销",
					});
				if (mode === "error")
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "隔离验收：任务查询失败",
					});
				const rows = Array.from({ length: 51 }, (_, index) => ({
					id: `task-${index}`,
					status: "PENDING",
					version: 1,
					basisAt: "2026-10-01T00:00:00Z",
					dueAt: "2026-10-31T00:00:00Z",
					reminderAt: "2026-10-28T00:00:00Z",
					completedAt: null,
					completionSource: null,
					latestFollowUp:
						index === 0 || mode === "unsupported"
							? null
							: { source: "refer_follow_remark", at: "2026-10-08T18:30:00Z" },
					createdAt: "2026-10-02T00:00:00Z",
					executorId: "task-rules-fixture",
					rule: rules[0],
					company: {
						id: `company-${index}`,
						name: `隔离客户 ${index + 1}`,
						lastActivityAt: index === 0 ? null : "2026-10-08T16:15:00Z",
					},
				})).filter(
					(row) =>
						(!input.status || row.status === input.status) &&
						`${row.company.name} ${row.rule?.name}`.includes(input.q),
				);
				return {
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
					executor: { id: "task-rules-fixture", name: "隔离执行人" },
					followUpStatus: mode === "unsupported" ? "UNAVAILABLE" : "AVAILABLE",
				};
			}),
		followTaskRules: t.procedure
			.input(
				z.object({ q: z.string(), page: z.number(), pageSize: z.number() }),
			)
			.query(async ({ input }) => {
				calls.push({ query: input });
				if (
					calls.some(
						(call) =>
							typeof call === "object" && call !== null && "remove" in call,
					)
				)
					await Bun.sleep(4000);
				if (mode === "error")
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "隔离验收：规则查询失败",
					});
				const matched = rules.filter((row) =>
					`${row.name} ${row.description}`
						.toLowerCase()
						.includes(input.q.toLowerCase()),
				);
				return {
					rows: matched
						.slice(
							(input.page - 1) * input.pageSize,
							input.page * input.pageSize,
						)
						.map((row) => ({
							...row,
							target: mode === "invalid-target" ? null : row.target,
							targetInvalid: mode === "invalid-target",
						})),
					total: matched.length,
				};
			}),
		followTaskRuleOptions: t.procedure.query(() => ({
			roles: [{ id: "role-one", name: "隔离执行角色" }],
			members:
				mode === "missing-member"
					? []
					: [{ id: "member-one", name: "隔离同事" }],
			stages: [],
			sources: { configured: false, rows: [] },
		})),
		saveFollowTaskRule: t.procedure
			.input(z.unknown())
			.mutation(async ({ input }) => {
				calls.push({ save: input });
				await Bun.sleep(800);
				const row = rules[0];
				if (!row) throw new Error("Missing fixture rule");
				row.version++;
				row.description = `并发修改版本 ${row.version}`;
				throw new TRPCError({
					code: "CONFLICT",
					message: "隔离验收：规则已变更",
				});
			}),
		deleteFollowTaskRule: t.procedure
			.input(z.unknown())
			.mutation(async ({ input }) => {
				calls.push({ remove: input });
				await Bun.sleep(800);
				throw new TRPCError({
					code: "CONFLICT",
					message: "隔离验收：规则已变更",
				});
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-task-rules.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing rules fixture bundle");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch(request) {
		const url = new URL(request.url);
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/fixture/mode" && request.method === "POST") {
			const value = url.searchParams.get("value");
			if (
				!value ||
				![
					"normal",
					"error",
					"readonly",
					"no-read",
					"unsupported",
					"member-row",
					"missing-member",
					"empty-condition",
					"invalid-target",
				].includes(value)
			)
				return new Response("Invalid mode", { status: 400 });
			mode = value;
			if (value === "empty-condition" && rules[0])
				rules[0].target = {
					mode: "AND",
					conditions: [
						{ field: "customerLevel", operator: "eq", value: "OldLevel" },
					],
				};
			if (value === "member-row") {
				const row = rules[0];
				if (row) {
					row.executorMode = "MEMBER";
					row.roleIds = [];
					row.memberIds = ["member-one"];
				}
			}
			return Response.json({ mode });
		}
		if (url.pathname === "/fixture/probe")
			return Response.json({
				calls,
				mode,
				rules,
				database: "none",
				providerSending: false,
			});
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
				'<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Isolated task rules</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{ headers: { "content-type": "text/html" } },
			);
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false })}\n`,
);
